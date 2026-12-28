import {
	BASIS_WEIGHT_FIELDS,
	CHECK_COLUMNS,
	EDGE_CODES,
	EDGE_COLUMNS,
	SOURCE_FIELDS,
	targetColumn,
	WEIGHT_COLUMNS,
	weightingBases,
} from "./crosswalkColumns.ts";
import { type SQLOutputValue } from "@uk-data-atlas/atlas-db";
import type { CrosswalkArtifact } from "./crosswalkTypes.ts";
import type { CrosswalkInventory } from "./crosswalkInventory.ts";
import type { CrosswalkAreaEdge } from "./translation.ts";
import { atlasDatabasePath } from "@uk-data-atlas/atlas-db";
import {
	decodeSql,
	openBuildMetadata,
	openReadOnlyDatabase,
	type ReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";

/**
 * Crosswalks as integer edges between area versions (layer 3 of
 * docs/sqlite-schema-design.md). An edge relates a source area version to a
 * target area version. Weights are rows by basis, matching diagnostics are a
 * sparse check table. Labels come from the canonical area versions.
 *
 * Order is not stored: records are in source code order and targets in target
 * code order, and the build refuses input that is not. JSON endpoint fields
 * are derived from the stored facts, with a consistent field order.
 */

type Values = Record<string, SQLOutputValue>;

// Output areas have no names, and a crosswalk can hold 190,000 of them.
const NO_LABELS: string[] = [];
Object.freeze(NO_LABELS);

const canonicalLabels = (
	name: SQLOutputValue,
	aliases: SQLOutputValue,
): string[] => {
	const names = name ? [name as string] : NO_LABELS;
	return aliases === null
		? names
		: names.concat(JSON.parse(aliases as string) as string[]);
};

/**
 * An area's code and labels, held once however many records name it. A
 * crosswalk to larger areas names each of them many times.
 */
const sharedNames = () => {
	const names = new Map<number, { code: string; labels: string[] }>();
	return (versionId: number, row: Values) => {
		let known = names.get(versionId);
		if (!known)
			names.set(
				versionId,
				(known = {
					code: row.code as string,
					labels: canonicalLabels(row.name, row.aliases),
				}),
			);
		return known;
	};
};

export const readSqliteCrosswalkInventory = (
	repositoryRoot: string,
	databasePath = atlasDatabasePath(repositoryRoot),
): CrosswalkInventory => {
	const database = openReadOnlyDatabase(databasePath);
	try {
		const build = openBuildMetadata(databasePath);
		let header;
		let coverage: unknown[] = [];
		let built = new Map<string, Record<string, unknown>>();
		try {
			header = build
				.prepare(
					"SELECT schema_version AS schemaVersion, content_hash AS contentHash, area_inventory_hash AS areaInventoryHash FROM crosswalk_inventory_metadata",
				)
				.get();
			coverage = build
				.prepare(
					"SELECT geography, boundary_release AS boundaryRelease, area_count AS areaCount, related_area_count AS relatedAreaCount FROM crosswalk_coverage_entry ORDER BY position",
				)
				.all();
			built = new Map(
				build
					.prepare(
						"SELECT slug, record_count AS recordCount, artifact, content_hash AS contentHash FROM crosswalk_build",
					)
					.all()
					.map((row) => [row.slug as string, row]),
			);
		} finally {
			build.release();
		}
		if (!header || header.schemaVersion !== 1)
			throw new Error("Invalid SQLite crosswalk inventory");
		const crosswalks = database
			.prepare(
				"SELECT c.*, f.geography AS fromGeography, f.release AS fromRelease, t.geography AS toGeography, t.release AS toRelease FROM crosswalk c JOIN area_release f ON f.id = c.from_release_id JOIN area_release t ON t.id = c.to_release_id ORDER BY c.inventory_position",
			)
			.all()
			.map((row) => {
				const artifact = built.get(row.slug as string);
				if (!artifact)
					throw new Error(`Missing crosswalk build row ${row.slug}`);
				return {
					id: row.slug,
					from: {
						geography: row.fromGeography,
						boundaryRelease: row.fromRelease,
					},
					to: {
						geography: row.toGeography,
						boundaryRelease: row.toRelease,
					},
					method: row.method,
					quality: row.quality,
					...(row.purpose === null
						? {}
						: { relationshipPurpose: row.purpose }),
					weighting: JSON.parse(row.weighting as string),
					recordCount: artifact.recordCount,
					artifact: artifact.artifact,
					contentHash: artifact.contentHash,
				};
			});
		return {
			schemaVersion: 1,
			contentHash: header.contentHash,
			crosswalks,
			...(header.areaInventoryHash === null
				? {}
				: {
						releaseCoverage: {
							areaInventoryHash: header.areaInventoryHash,
							releases: coverage,
						},
					}),
		} as CrosswalkInventory;
	} finally {
		database.release();
	}
};

/**
 * An endpoint in its crosswalk's field order, leaving out absent fields. Every
 * order starts with the code and labels; an endpoint with nothing else is the
 * shared names object itself.
 */
const endpointOf = (
	order: string[],
	row: Values,
	names: { code: string; labels: string[] },
	column: (key: string) => string | undefined,
): Record<string, unknown> => {
	let value: Record<string, unknown> = names;
	for (const key of order) {
		if (key === "code" || key === "labels") continue;
		const field = row[column(key)!];
		if (field === null || field === undefined) continue;
		if (value === names) value = { ...names };
		value[key] = field;
	}
	return value;
};

/** `reserve` hears the crosswalk's size before its records are read. */
export const readSqliteCrosswalk = (
	repositoryRoot: string,
	expected: CrosswalkInventory["crosswalks"][number],
	databasePath = atlasDatabasePath(repositoryRoot),
	reserve?: (bytes: number) => void,
) => {
	const database = openReadOnlyDatabase(databasePath);
	try {
		const row = database
			.prepare(
				"SELECT c.*, f.geography AS from_geography, f.release AS from_release, t.geography AS to_geography, t.release AS to_release FROM crosswalk c JOIN area_release f ON f.id = c.from_release_id JOIN area_release t ON t.id = c.to_release_id WHERE c.slug = ?",
			)
			.get(expected.id);
		const build = openBuildMetadata(databasePath);
		let built;
		try {
			built = build
				.prepare(
					"SELECT content_hash AS contentHash, bytes FROM crosswalk_build WHERE slug = ?",
				)
				.get(expected.id);
		} finally {
			build.release();
		}
		if (!row || !built || built.contentHash !== expected.contentHash)
			throw new Error(`Invalid crosswalk artifact ${expected.id}`);
		reserve?.(built.bytes as number);
		const id = row.id as number;
		const basis = row.basis_id as string | null;
		// A crosswalk weighted on several bases keeps each basis's weights
		// under its target's `bases`, and leaves coverage to be summed.
		const bases = weightingBases(JSON.parse(row.weighting as string));
		const sourceOrder = [
			"code",
			"labels",
			...(bases
				? [
						...(bases.includes("area") ? ["areaM2"] : []),
						...(bases.includes("population") ? ["population"] : []),
					]
				: basis === "area"
					? ["areaM2", "coverage"]
					: basis === "population"
						? ["population", "coverage"]
						: basis === "postcodes"
							? ["coverage"]
							: []),
		];
		const targetOrder = [
			"code",
			"labels",
			"weight",
			"postcodes",
			"population",
			"overlapAreaM2",
			"sourceShare",
			"targetShare",
			"change",
			"relation",
			"containedShare",
			"outsideWidthM",
			"match",
			"widestDifferenceM",
			"claimedDifferenceM",
		];
		const weightsByBasis = new Map<string, Record<string, unknown>>();
		if (bases)
			for (const weight of database
				.prepare(
					`SELECT from_version_id, to_version_id, basis_id, ${Object.values(BASIS_WEIGHT_FIELDS).join(", ")} FROM crosswalk_weight WHERE crosswalk_id = ?`,
				)
				.iterate(id)) {
				const key = `${weight.from_version_id}:${weight.to_version_id}`;
				let entry = weightsByBasis.get(key);
				if (!entry) weightsByBasis.set(key, (entry = {}));
				const fields: Record<string, unknown> = {};
				for (const [field, column] of Object.entries(
					BASIS_WEIGHT_FIELDS,
				))
					if (weight[column] !== null) fields[field] = weight[column];
				entry[weight.basis_id as string] = fields;
			}
		const withBases = (
			target: Record<string, unknown>,
			byBasis: Record<string, unknown> | undefined,
		) => {
			const { code, labels, ...rest } = target;
			const ordered: Record<string, unknown> = {};
			for (const name of bases!)
				if (byBasis?.[name]) ordered[name] = byBasis[name];
			return { code, labels, bases: ordered, ...rest };
		};
		const namesOf = sharedNames();
		const targets = new Map<number, object[]>();
		for (const target of database
			.prepare(
				`SELECT e.from_version_id, e.to_version_id, a.code, v.name, v.aliases, ${[
					...EDGE_COLUMNS.map(
						(column) =>
							`${decodeSql(EDGE_CODES[column], `e.${column}`)} AS ${column}`,
					),
					...WEIGHT_COLUMNS.map((column) => `w.${column}`),
					...CHECK_COLUMNS.map((column) => `k.${column}`),
				].join(", ")}
				FROM crosswalk_edge e
				JOIN area_version v ON v.id = e.to_version_id
				JOIN area a ON a.id = v.area_id
				LEFT JOIN crosswalk_weight w ON w.crosswalk_id = e.crosswalk_id AND w.from_version_id = e.from_version_id AND w.to_version_id = e.to_version_id AND w.basis_id = ?2
				LEFT JOIN crosswalk_edge_check k ON k.crosswalk_id = e.crosswalk_id AND k.from_version_id = e.from_version_id AND k.to_version_id = e.to_version_id
				WHERE e.crosswalk_id = ?1
				ORDER BY e.from_version_id, a.code`,
			)
			.iterate(id, basis)) {
			const from = target.from_version_id as number;
			const endpoint = endpointOf(
				targetOrder,
				target,
				namesOf(target.to_version_id as number, target),
				(key) => targetColumn(key, basis),
			);
			const entry = bases
				? withBases(
						endpoint,
						weightsByBasis.get(`${from}:${target.to_version_id}`),
					)
				: endpoint;
			// Most sources have one target. Pushing onto an empty array would
			// give each of them room for 17.
			const list = targets.get(from);
			if (list) list.push(entry);
			else targets.set(from, [entry]);
		}
		const records: object[] = [];
		for (const source of database
			.prepare(
				`SELECT v.id, a.code, v.name, v.aliases, v.area_m2, v.population, s.coverage
				FROM (SELECT from_version_id AS id FROM crosswalk_edge WHERE crosswalk_id = ?1
					UNION SELECT from_version_id FROM crosswalk_source WHERE crosswalk_id = ?1) x
				JOIN area_version v ON v.id = x.id
				JOIN area a ON a.id = v.area_id
				LEFT JOIN crosswalk_source s ON s.crosswalk_id = ?1 AND s.from_version_id = v.id
				ORDER BY a.code`,
			)
			.iterate(id))
			records.push({
				source: endpointOf(
					sourceOrder,
					source,
					namesOf(source.id as number, source),
					(key) => SOURCE_FIELDS[key],
				),
				// Copied to drop the room left by pushing.
				targets: targets.get(source.id as number)?.slice() ?? [],
			});
		if (records.length !== expected.recordCount)
			throw new Error(`Invalid crosswalk artifact ${expected.id}`);
		return {
			artifact: {
				schemaVersion: 1,
				id: row.slug,
				method: row.method,
				quality: row.quality,
				...(row.purpose === null
					? {}
					: { relationshipPurpose: row.purpose }),
				weighting: JSON.parse(row.weighting as string),
				from: {
					geography: row.from_geography,
					boundaryRelease: row.from_release,
				},
				to: {
					geography: row.to_geography,
					boundaryRelease: row.to_release,
				},
				...(row.provenance === null
					? {}
					: { provenance: JSON.parse(row.provenance as string) }),
				...(row.validation === null
					? {}
					: { validation: JSON.parse(row.validation as string) }),
				records,
				contentHash: built.contentHash,
			} as CrosswalkArtifact,
			bytes: built.bytes as number,
		};
	} finally {
		database.release();
	}
};

type StoredCrosswalk = {
	id: number;
	basis: string | null;
	releases: Record<"from" | "to", number>;
};

/**
 * Edges of single areas, read by the edge table's indexes on each side. A
 * whole crosswalk can be tens of megabytes parsed, and an area's relationships
 * are a few rows of each crosswalk naming its release.
 */
export class SqliteCrosswalkEdges {
	private generation?: number;
	private readonly stored = new Map<string, StoredCrosswalk>();
	private readonly entries: Map<
		string,
		CrosswalkInventory["crosswalks"][number]
	>;
	private readonly databasePath: string;

	constructor(
		repositoryRoot: string,
		inventory: CrosswalkInventory,
		databasePath = atlasDatabasePath(repositoryRoot),
	) {
		this.databasePath = databasePath;
		this.entries = new Map(
			inventory.crosswalks.map((entry) => [entry.id, entry]),
		);
	}

	of(id: string, side: "from" | "to", code: string): CrosswalkAreaEdge[] {
		const database = openReadOnlyDatabase(this.databasePath);
		try {
			const crosswalk = this.crosswalk(database, id);
			// CROSS JOIN reads the code's index first. Left to choose, SQLite
			// walks every area of the release.
			const area = database
				.prepare(
					"SELECT v.id FROM area a CROSS JOIN area_version v ON v.area_id = a.id AND v.release_id = ?2 WHERE a.code = ?1",
				)
				.get(code, crosswalk.releases[side]);
			if (!area) return [];
			const other = side === "from" ? "to" : "from";
			const { basis } = crosswalk;
			const column = (key: string) => targetColumn(key, basis)!;
			const rows = database
				.prepare(
					`SELECT a.code, v.name, v.aliases,
						${decodeSql(EDGE_CODES.relation, "e.relation")} AS relation,
						w.overlap, w.source_share, w.target_share,
						k.overlap_area_m2, k.check_source_share, k.check_target_share,
						(SELECT count(*) FROM crosswalk_edge n WHERE n.crosswalk_id = e.crosswalk_id AND n.${other}_version_id = e.${other}_version_id) AS other_count
					FROM crosswalk_edge e
					JOIN area_version v ON v.id = e.${other}_version_id
					JOIN area a ON a.id = v.area_id
					LEFT JOIN crosswalk_weight w ON w.crosswalk_id = e.crosswalk_id AND w.from_version_id = e.from_version_id AND w.to_version_id = e.to_version_id AND w.basis_id = ?3
					LEFT JOIN crosswalk_edge_check k ON k.crosswalk_id = e.crosswalk_id AND k.from_version_id = e.from_version_id AND k.to_version_id = e.to_version_id
					WHERE e.crosswalk_id = ?1 AND e.${side}_version_id = ?2
					ORDER BY a.code`,
				)
				.all(crosswalk.id, area.id as number, basis);
			return rows.map((row) => {
				// The rows are the area's own edges, so their number is its count.
				const edge: Record<string, unknown> = {
					code: row.code,
					labels: canonicalLabels(row.name, row.aliases),
					sourceTargetCount:
						side === "from" ? rows.length : row.other_count,
					targetSourceCount:
						side === "from" ? row.other_count : rows.length,
				};
				for (const key of [
					"relation",
					"overlapAreaM2",
					"sourceShare",
					"targetShare",
				]) {
					const value = row[column(key)];
					if (value !== null) edge[key] = value;
				}
				return edge as CrosswalkAreaEdge;
			});
		} finally {
			database.release();
		}
	}

	codes(id: string, side: "from" | "to"): string[] {
		const database = openReadOnlyDatabase(this.databasePath);
		try {
			return database
				.prepare(
					`SELECT a.code FROM (SELECT DISTINCT ${side}_version_id AS id FROM crosswalk_edge WHERE crosswalk_id = ?) x JOIN area_version v ON v.id = x.id JOIN area a ON a.id = v.area_id`,
				)
				.all(this.crosswalk(database, id).id)
				.map((row) => row.code as string);
		} finally {
			database.release();
		}
	}

	/** A crosswalk's row, checked once against the inventory for each file read. */
	private crosswalk(database: ReadOnlyDatabase, id: string): StoredCrosswalk {
		if (this.generation !== database.generation) {
			this.stored.clear();
			this.generation = database.generation;
		}
		const known = this.stored.get(id);
		if (known) return known;
		const row = database
			.prepare(
				"SELECT id, basis_id, from_release_id, to_release_id FROM crosswalk WHERE slug = ?",
			)
			.get(id);
		const build = openBuildMetadata(this.databasePath);
		let contentHash;
		try {
			contentHash = build
				.prepare(
					"SELECT content_hash AS contentHash FROM crosswalk_build WHERE slug = ?",
				)
				.get(id)?.contentHash;
		} finally {
			build.release();
		}
		if (
			!row ||
			!contentHash ||
			contentHash !== this.entries.get(id)?.contentHash
		)
			throw new Error(`Invalid crosswalk artifact ${id}`);
		const stored = {
			id: row.id as number,
			basis: row.basis_id as string | null,
			releases: {
				from: row.from_release_id as number,
				to: row.to_release_id as number,
			},
		};
		this.stored.set(id, stored);
		return stored;
	}
}
