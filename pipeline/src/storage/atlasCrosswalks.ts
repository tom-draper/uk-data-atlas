import {
	CHECK_COLUMNS,
	EDGE_CODES,
	EDGE_COLUMNS,
	BASIS_WEIGHT_FIELDS,
	SOURCE_FIELDS,
	targetColumn,
	WEIGHT_COLUMNS,
	weightingBases,
} from "@uk-data-atlas/relationships/crosswalk-columns";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { CrosswalkArtifact } from "@uk-data-atlas/relationships";
import type { CrosswalkInventory } from "@uk-data-atlas/relationships";
import type { SqliteTable } from "@uk-data-atlas/artifacts";
import { readStoredText } from "@uk-data-atlas/artifacts";
import { codeCheckSql, codeOf, decodeSql } from "@uk-data-atlas/atlas-db";
import { addAreaVersion } from "./atlasAreas.ts";
import { IdRegistries } from "../ids/idRegistries.ts";
import {
	EXACT_EDGE_SQL,
	SINGLE_TARGET_SQL,
} from "../crosswalk-weights/exactEdges.ts";
import { WEIGHT_BASES_FROM_COUNTS } from "../crosswalk-weights/bases.ts";
import { readJsonSync } from "../lib/json.ts";

/**
 * Crosswalks as integer edges between area versions (layer 3 of
 * docs/sqlite-schema-design.md). An edge relates a source area version to a
 * target area version. Weights are rows by basis, matching diagnostics are a
 * sparse check table. Labels come from the canonical area versions.
 *
 * Order is not stored: records are in source code order and targets in target
 * code order, and the build refuses input that is not. JSON endpoint field
 * order is derived by readers rather than stored.
 */

type Endpoint = Record<string, unknown> & { code: string; labels: string[] };

/** Bases a crosswalk artifact can declare as its own. */
const WEIGHT_BASES: Record<string, string> = {
	area: "Area of overlap, in square metres",
	population: "Residents in the overlap",
};

/** What an endpoint needs from its area version, as the database holds it. */
type KnownVersion = {
	id: number;
	areaM2: number | null;
	population: number | null;
};

const validLabels = (labels: unknown[]) => {
	for (const label of labels) if (typeof label !== "string") return false;
	return true;
};

/**
 * Find or add an endpoint's area version, recording source area facts. Every
 * crosswalk record names two endpoints, and the same areas recur in each
 * crosswalk of a release, so a release's versions are read once, on first
 * use, rather than looked up by code millions of times. The only writes to
 * `area_version` in between are this function's own, and each one is
 * mirrored in what it remembers.
 */
const areaEndpoints = (database: DatabaseSync, ids: IdRegistries) => {
	const find = database.prepare(
		"SELECT v.id, v.area_m2 AS areaM2, v.population FROM area a JOIN area_version v ON v.area_id = a.id WHERE a.code = ? AND a.geography_id = (SELECT g.id FROM area_release r JOIN geography g ON g.slug = r.geography WHERE r.id = ?) AND v.release_id = ?",
	);
	const readRelease = database.prepare(
		"SELECT a.code, v.id, v.area_m2, v.population FROM area_version v CROSS JOIN area a ON a.id = v.area_id WHERE v.release_id = ? AND a.geography_id = (SELECT g.id FROM area_release r JOIN geography g ON g.slug = r.geography WHERE r.id = ?)",
	);
	readRelease.setReturnArrays(true);
	const add = addAreaVersion(database, ids);
	const updateFacts = database.prepare(
		"UPDATE area_version SET area_m2 = coalesce(area_m2, ?), population = coalesce(population, ?) WHERE id = ?",
	);
	const known = new Map<number, Map<string, KnownVersion>>();
	const versionsOf = (release: number) => {
		let versions = known.get(release);
		if (!versions) {
			versions = new Map();
			for (const raw of readRelease.iterate(release, release)) {
				const [code, id, areaM2, population] = raw as unknown as [
					string,
					number,
					number | null,
					number | null,
				];
				versions.set(code, { id, areaM2, population });
			}
			known.set(release, versions);
		}
		return versions;
	};
	const endpoint = (
		value: Endpoint,
		release: number,
		versions: Map<string, KnownVersion>,
		isSource: boolean,
	) => {
		if (
			typeof value.code !== "string" ||
			!Array.isArray(value.labels) ||
			!validLabels(value.labels)
		)
			throw new Error(`Invalid crosswalk area ${release}/${value.code}`);
		let area = versions.get(value.code);
		if (!area) {
			add(
				release,
				value.code,
				value.labels[0] ?? "",
				JSON.stringify(value.labels.slice(1)),
			);
			const added = find.get(value.code, release, release)!;
			area = {
				id: Number(added.id),
				areaM2: added.areaM2 as number | null,
				population: added.population as number | null,
			};
			versions.set(value.code, area);
		}
		if (isSource) {
			for (const key of ["areaM2", "population"] as const) {
				const fact = value[key];
				if (
					fact !== undefined &&
					(typeof fact !== "number" ||
						!Number.isFinite(fact) ||
						(area[key] !== null && area[key] !== fact))
				)
					throw new Error(
						`Conflicting crosswalk area fact ${release}/${value.code}/${key}`,
					);
			}
			if (
				(area.areaM2 === null && value.areaM2 !== undefined) ||
				(area.population === null && value.population !== undefined)
			) {
				updateFacts.run(
					(value.areaM2 as number | undefined) ?? null,
					(value.population as number | undefined) ?? null,
					area.id,
				);
				area.areaM2 =
					area.areaM2 ?? (value.areaM2 as number | undefined) ?? null;
				area.population =
					area.population ??
					(value.population as number | undefined) ??
					null;
			}
		}
		return area.id;
	};
	return {
		versionsOf,
		endpoint,
		releaseFinished: (release: number) => known.delete(release),
	};
};

/**
 * `ids` gives each crosswalk the id it was first given, whatever its place in
 * the inventory, which `inventory_position` keeps.
 */
export const crosswalkTables = (
	directory: string,
	ids: IdRegistries = IdRegistries.memory(),
): Record<string, SqliteTable> => {
	const inventory: CrosswalkInventory = readJsonSync(
		join(directory, "crosswalk-inventory.json"),
	);
	const read = (entry: CrosswalkInventory["crosswalks"][number]) => {
		const text = readStoredText(join(directory, entry.artifact));
		const artifact: CrosswalkArtifact = JSON.parse(text);
		if (
			artifact.schemaVersion !== 1 ||
			artifact.contentHash !== entry.contentHash ||
			artifact.records.length !== entry.recordCount
		)
			throw new Error(`Invalid crosswalk artifact ${entry.id}`);
		for (const key of [
			"id",
			"method",
			"quality",
			"relationshipPurpose",
			"weighting",
			"from",
			"to",
		] as const)
			if (
				artifact[key] !== undefined &&
				!isDeepStrictEqual(artifact[key], entry[key])
			)
				throw new Error(
					`Crosswalk ${entry.id} has inconsistent ${key}`,
				);
		const bytes = Buffer.byteLength(text);
		sizes.set(entry.id, bytes);
		return { artifact, bytes };
	};
	/** The stored size of each artifact, noted as `read` checks it. */
	const sizes = new Map<string, number>();
	const knownBasis = (basis: unknown) =>
		typeof basis === "string" &&
		(basis in WEIGHT_BASES || basis === "postcodes");
	/**
	 * The crosswalk's own basis, or null when it has none or lists several,
	 * and the bases it is weighted on.
	 */
	const basisOf = (entry: CrosswalkInventory["crosswalks"][number]) => {
		const weighting = entry.weighting as { status: string; basis?: string };
		if (weighting.status !== "provided")
			return { basis: null, bases: [] as string[] };
		const bases = weightingBases(weighting);
		if (bases) {
			if (
				weighting.basis !== undefined ||
				bases.length === 0 ||
				new Set(bases).size !== bases.length ||
				!bases.every(knownBasis)
			)
				throw new Error(
					`Crosswalk ${entry.id} has invalid weight bases ${JSON.stringify(bases)}`,
				);
			return { basis: null, bases };
		}
		if (!knownBasis(weighting.basis))
			throw new Error(
				`Crosswalk ${entry.id} has unknown weight basis ${weighting.basis}`,
			);
		return { basis: weighting.basis!, bases: [weighting.basis!] };
	};
	/**
	 * Insert each header and its rows from the same artifact. The edge
	 * indexes are built once the load is complete.
	 */
	function* sources(database: DatabaseSync) {
		const { versionsOf, endpoint, releaseFinished } = areaEndpoints(
			database,
			ids,
		);
		const insert = (table: string, count: number) =>
			database.prepare(
				`INSERT INTO ${table} VALUES (${Array.from({ length: count }, () => "?").join(", ")})`,
			);
		const addCrosswalk = insert("crosswalk", 12);
		const addEdge = insert("crosswalk_edge", 3 + EDGE_COLUMNS.length);
		const addWeight = insert("crosswalk_weight", 4 + WEIGHT_COLUMNS.length);
		const addCheck = insert(
			"crosswalk_edge_check",
			3 + CHECK_COLUMNS.length,
		);
		const release = database.prepare(
			"SELECT id FROM area_release WHERE geography = ? AND release = ?",
		);
		const position = (side: {
			geography: string;
			boundaryRelease: string;
		}) => {
			const row = release.get(side.geography, side.boundaryRelease);
			if (!row)
				throw new Error(
					`Missing crosswalk area release ${side.geography}/${side.boundaryRelease}`,
				);
			return Number(row.id);
		};
		const allowed = new Set([
			"schemaVersion",
			"id",
			"method",
			"quality",
			"relationshipPurpose",
			"weighting",
			"from",
			"to",
			"provenance",
			"validation",
			"records",
			"contentHash",
		]);
		const lastUse = new Map<number, number>();
		const releases = inventory.crosswalks.map((entry, index) => {
			const source = position(entry.from);
			const target = position(entry.to);
			lastUse.set(source, index);
			lastUse.set(target, index);
			return { source, target };
		});
		for (const [
			inventoryPosition,
			entry,
		] of inventory.crosswalks.entries()) {
			const { artifact } = read(entry);
			for (const key of Object.keys(artifact))
				if (!allowed.has(key))
					throw new Error(`Unknown crosswalk metadata field ${key}`);
			const crosswalk = ids.crosswalk.assign(entry.id);
			const { source, target } = releases[inventoryPosition]!;
			const { basis, bases } = basisOf(entry);
			const several = basis === null && bases.length > 0;
			addCrosswalk.run(
				crosswalk,
				entry.id,
				inventoryPosition,
				source,
				target,
				entry.method,
				entry.quality,
				entry.relationshipPurpose ?? null,
				JSON.stringify(entry.weighting),
				basis,
				artifact.provenance === undefined
					? null
					: JSON.stringify(artifact.provenance),
				artifact.validation === undefined
					? null
					: JSON.stringify(artifact.validation),
			);
			const sourceVersions = versionsOf(source);
			const targetVersions = versionsOf(target);
			const targetColumns = new Map<string, string>();
			let previousSource: string | undefined;
			for (const record of artifact.records) {
				const value = record.source as Endpoint;
				if (
					previousSource !== undefined &&
					!(previousSource < value.code)
				)
					throw new Error(
						`Crosswalk ${entry.id} records are not in source code order`,
					);
				previousSource = value.code;
				for (const key of Object.keys(value))
					if (
						key !== "code" &&
						key !== "labels" &&
						!(key in SOURCE_FIELDS)
					)
						throw new Error(
							`Unknown crosswalk endpoint field ${key}`,
						);
				const from = endpoint(value, source, sourceVersions, true);
				// Coverage is per basis, so a crosswalk weighted on several
				// leaves it to be summed from the source shares.
				if (
					(value.areaM2 !== undefined && !bases.includes("area")) ||
					(value.population !== undefined &&
						!bases.includes("population")) ||
					(value.coverage !== undefined && basis === null)
				)
					throw new Error(
						`Crosswalk ${entry.id} has source facts outside its weight basis`,
					);
				const coverage = value.coverage as number | undefined;
				if (coverage !== undefined || record.targets.length === 0)
					yield [crosswalk, from, coverage ?? null];
				let previousTarget: string | undefined;
				for (const raw of record.targets) {
					const value = raw as Endpoint;
					if (
						previousTarget !== undefined &&
						!(previousTarget < value.code)
					)
						throw new Error(
							`Crosswalk ${entry.id} targets of ${previousSource} are not in code order`,
						);
					previousTarget = value.code;
					const to = endpoint(value, target, targetVersions, false);
					let relation: number | null = null;
					let change: number | null = null;
					let weight: SQLInputValue | undefined;
					let overlap: SQLInputValue = null;
					let sourceShare: SQLInputValue = null;
					let targetShare: SQLInputValue = null;
					let checks: Record<string, SQLInputValue> | undefined;
					let byBasis: Record<string, unknown> | undefined;
					for (const key in value) {
						if (
							key === "code" ||
							key === "labels" ||
							!Object.hasOwn(value, key)
						)
							continue;
						if (several && key === "bases") {
							byBasis = value.bases as Record<string, unknown>;
							continue;
						}
						let column = targetColumns.get(key);
						if (column === undefined) {
							column = targetColumn(key, basis);
							if (typeof column !== "string")
								throw new Error(
									`Unknown crosswalk endpoint field ${key}`,
								);
							targetColumns.set(key, column);
						}
						const field = value[key] as SQLInputValue;
						if (field === null)
							throw new Error(
								`Crosswalk ${entry.id} has a null ${key}, which cannot be told from a missing one`,
							);
						switch (column) {
							case "relation":
								relation = codeOf<string>(
									EDGE_CODES.relation,
									String(field),
								);
								break;
							case "change":
								change = codeOf<string>(
									EDGE_CODES.change,
									String(field),
								);
								break;
							case "weight":
								weight = field;
								break;
							case "overlap":
								overlap = field;
								break;
							case "source_share":
								sourceShare = field;
								break;
							case "target_share":
								targetShare = field;
								break;
							default:
								(checks ??= Object.create(null))[column] =
									field;
						}
					}
					addEdge.run(crosswalk, from, to, relation, change);
					if (several) {
						const entries = Object.entries(byBasis ?? {});
						if (entries.length === 0)
							throw new Error(
								`Crosswalk ${entry.id} has a target without a weight`,
							);
						for (const [name, raw] of entries) {
							if (!bases.includes(name))
								throw new Error(
									`Crosswalk ${entry.id} has a weight on ${name}, which it does not list`,
								);
							const fields = raw as Record<string, unknown>;
							for (const key of Object.keys(fields))
								if (!(key in BASIS_WEIGHT_FIELDS))
									throw new Error(
										`Unknown crosswalk weight field ${key}`,
									);
							if (typeof fields.weight !== "number")
								throw new Error(
									`Crosswalk ${entry.id} has a target without a weight`,
								);
							addWeight.run(
								crosswalk,
								from,
								to,
								name,
								...Object.keys(BASIS_WEIGHT_FIELDS).map(
									(key) =>
										(fields[key] as SQLInputValue) ?? null,
								),
							);
						}
					} else if (basis !== null) {
						if (weight === undefined)
							throw new Error(
								`Crosswalk ${entry.id} has a target without a weight`,
							);
						addWeight.run(
							crosswalk,
							from,
							to,
							basis,
							weight,
							overlap,
							sourceShare,
							targetShare,
						);
					}
					if (checks)
						addCheck.run(
							crosswalk,
							from,
							to,
							...CHECK_COLUMNS.map(
								(column) => checks[column] ?? null,
							),
						);
				}
			}
			// Once the last crosswalk has used a release, drop its area lookup.
			if (lastUse.get(source) === inventoryPosition)
				releaseFinished(source);
			if (lastUse.get(target) === inventoryPosition)
				releaseFinished(target);
		}
		// An area's edges across every crosswalk need a separate index
		// because the primary key starts with the crosswalk. Target first, so
		// area_hierarchy finds an area's children without naming a crosswalk.
		database.exec(
			"CREATE INDEX crosswalk_edge_to ON crosswalk_edge (to_version_id, crosswalk_id)",
		);
		database.exec(
			"CREATE INDEX crosswalk_edge_from ON crosswalk_edge (from_version_id)",
		);
	}
	const edgeKey = [
		"crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id)",
		"from_version_id INTEGER NOT NULL REFERENCES area_version(id)",
		"to_version_id INTEGER NOT NULL REFERENCES area_version(id)",
	];
	const edgeReference =
		"FOREIGN KEY (crosswalk_id, from_version_id, to_version_id) REFERENCES crosswalk_edge (crosswalk_id, from_version_id, to_version_id)";
	return {
		crosswalk_inventory_metadata: {
			build: true,
			strict: true,
			columns: [
				"schema_version INTEGER NOT NULL",
				"content_hash TEXT NOT NULL",
				"area_inventory_hash TEXT",
			],
			rows: [
				[
					inventory.schemaVersion,
					inventory.contentHash,
					inventory.releaseCoverage?.areaInventoryHash ?? null,
				],
			],
		},
		crosswalk_coverage_entry: {
			build: true,
			strict: true,
			columns: [
				"geography TEXT NOT NULL",
				"boundary_release TEXT NOT NULL",
				"position INTEGER NOT NULL UNIQUE",
				"area_count INTEGER NOT NULL",
				"related_area_count INTEGER NOT NULL",
			],
			key: ["geography", "boundary_release"],
			rows: (inventory.releaseCoverage?.releases ?? []).map(
				(row, position) => [
					row.geography,
					row.boundaryRelease,
					position,
					row.areaCount,
					row.relatedAreaCount,
				],
			),
		},
		weight_basis: {
			strict: true,
			columns: ["id TEXT NOT NULL", "label TEXT NOT NULL"],
			key: ["id"],
			// The bases the build adds from held counts are rows too: see
			// crosswalk-weights/bases.ts.
			rows: Object.entries({
				...WEIGHT_BASES,
				...WEIGHT_BASES_FROM_COUNTS,
			}),
		},
		crosswalk: {
			rowid: true,
			strict: true,
			columns: [
				"id INTEGER",
				"slug TEXT NOT NULL UNIQUE",
				// The crosswalk's place in the inventory, which its id does not follow.
				"inventory_position INTEGER NOT NULL UNIQUE",
				"from_release_id INTEGER NOT NULL REFERENCES area_release(id)",
				"to_release_id INTEGER NOT NULL REFERENCES area_release(id)",
				"method TEXT NOT NULL",
				"quality TEXT NOT NULL",
				"purpose TEXT CHECK (purpose IN ('identity', 'membership'))",
				"weighting TEXT NOT NULL",
				"basis_id TEXT REFERENCES weight_basis(id)",
				"provenance TEXT",
				"validation TEXT",
			],
			key: ["id"],
			rows: [],
			indexes: [
				{
					name: "crosswalk_releases",
					columns: ["from_release_id", "to_release_id"],
				},
			],
		},
		// What each crosswalk artifact was built from, kept beside the
		// database: its path, hash, record count and stored size.
		crosswalk_build: {
			build: true,
			strict: true,
			columns: [
				"slug TEXT NOT NULL",
				"record_count INTEGER NOT NULL",
				"artifact TEXT NOT NULL",
				"content_hash TEXT NOT NULL",
				"bytes INTEGER NOT NULL",
			],
			key: ["slug"],
			rows: () =>
				inventory.crosswalks.map((entry) => [
					entry.id,
					entry.recordCount,
					entry.artifact,
					entry.contentHash,
					sizes.get(entry.id) ?? read(entry).bytes,
				]),
		},
		crosswalk_edge: {
			strict: true,
			columns: [
				...edgeKey,
				...EDGE_COLUMNS.map(
					(column) =>
						`${column} INTEGER CHECK (${codeCheckSql(EDGE_CODES[column], column)})`,
				),
			],
			key: ["crosswalk_id", "from_version_id", "to_version_id"],
			rows: [],
		},
		crosswalk_weight: {
			strict: true,
			columns: [
				...edgeKey,
				"basis_id TEXT NOT NULL REFERENCES weight_basis(id)",
				"weight REAL NOT NULL",
				"overlap REAL",
				"source_share REAL",
				"target_share REAL",
			],
			key: [
				"crosswalk_id",
				"from_version_id",
				"to_version_id",
				"basis_id",
			],
			constraints: [edgeReference],
			rows: [],
		},
		crosswalk_edge_check: {
			strict: true,
			columns: [
				...edgeKey,
				"contained_share REAL",
				"outside_width_m REAL",
				"match TEXT CHECK (match IN ('same-code', 'reissued', 'recoded'))",
				"widest_difference_m REAL",
				"claimed_difference_m REAL",
				"check_source_share REAL",
				"check_target_share REAL",
				"overlap_area_m2 REAL",
			],
			key: ["crosswalk_id", "from_version_id", "to_version_id"],
			constraints: [edgeReference],
			rows: [],
		},
		crosswalk_source: {
			strict: true,
			columns: [
				"crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id)",
				"from_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"coverage REAL",
			],
			key: ["crosswalk_id", "from_version_id"],
			rows: sources,
			views: {
				v_crosswalk_edge: `SELECT c.slug AS crosswalk, fa.code AS from_code, fv.name AS from_name, ta.code AS to_code, tv.name AS to_name, ${EDGE_COLUMNS.map((column) => `${decodeSql(EDGE_CODES[column], `e.${column}`)} AS ${column}`).join(", ")}, w.basis_id AS basis, w.weight, w.overlap, w.source_share, w.target_share
FROM crosswalk_edge e
JOIN crosswalk c ON c.id = e.crosswalk_id
JOIN area_version fv ON fv.id = e.from_version_id
JOIN area fa ON fa.id = fv.area_id
JOIN area_version tv ON tv.id = e.to_version_id
JOIN area ta ON ta.id = tv.area_id
LEFT JOIN crosswalk_weight w ON w.crosswalk_id = e.crosswalk_id AND w.from_version_id = e.from_version_id AND w.to_version_id = e.to_version_id`,
				v_crosswalk_weight: `SELECT c.slug AS crosswalk, fa.code AS from_code, ta.code AS to_code, w.basis_id AS basis, w.weight, w.overlap, w.source_share, w.target_share, 'stored' AS derivation, w.crosswalk_id, w.from_version_id, w.to_version_id
FROM crosswalk_weight w
JOIN crosswalk c ON c.id = w.crosswalk_id
JOIN area_version fv ON fv.id = w.from_version_id
JOIN area fa ON fa.id = fv.area_id
JOIN area_version tv ON tv.id = w.to_version_id
JOIN area ta ON ta.id = tv.area_id
UNION ALL
SELECT c.slug, fa.code, ta.code, b.id, 1.0, NULL, 1.0, NULL, 'exact', e.crosswalk_id, e.from_version_id, e.to_version_id
FROM crosswalk_edge e
JOIN crosswalk c ON c.id = e.crosswalk_id
JOIN area_version fv ON fv.id = e.from_version_id
JOIN area fa ON fa.id = fv.area_id
JOIN area_version tv ON tv.id = e.to_version_id
JOIN area ta ON ta.id = tv.area_id
CROSS JOIN weight_basis b
WHERE ${EXACT_EDGE_SQL}
AND NOT EXISTS (SELECT 1 FROM crosswalk_weight w WHERE w.crosswalk_id = e.crosswalk_id AND w.from_version_id = e.from_version_id AND w.to_version_id = e.to_version_id AND w.basis_id = b.id)
UNION ALL
SELECT c.slug, fa.code, ta.code, b.id, 1.0, NULL, NULL, NULL, 'single-target', e.crosswalk_id, e.from_version_id, e.to_version_id
FROM crosswalk_edge e
JOIN crosswalk c ON c.id = e.crosswalk_id
JOIN area_version fv ON fv.id = e.from_version_id
JOIN area fa ON fa.id = fv.area_id
JOIN area_version tv ON tv.id = e.to_version_id
JOIN area ta ON ta.id = tv.area_id
CROSS JOIN weight_basis b
WHERE ${SINGLE_TARGET_SQL}
AND NOT EXISTS (SELECT 1 FROM crosswalk_weight w WHERE w.crosswalk_id = e.crosswalk_id AND w.from_version_id = e.from_version_id AND w.to_version_id = e.to_version_id AND w.basis_id = b.id)`,
			},
		},
	};
};
