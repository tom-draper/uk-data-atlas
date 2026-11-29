import { SOURCE_FIELDS } from "@uk-data-atlas/relationships/crosswalk-source-fields";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { CrosswalkArtifact } from "@uk-data-atlas/relationships";
import type { CrosswalkInventory } from "@uk-data-atlas/relationships";
import type { SqliteTable } from "@uk-data-atlas/artifacts";
import { readStoredText } from "@uk-data-atlas/artifacts";
import {
	CROSSWALK_EDGE_CHANGES,
	CROSSWALK_EDGE_RELATIONS,
	codeCheckSql,
	codeOf,
	decodeSql,
} from "@uk-data-atlas/atlas-db";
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

/** Source fields beyond `code` and `labels`, and the column holding each. */
/** Target fields with the same place whatever the crosswalk's weighting. */
const EDGE_FIELDS: Record<string, string> = {
	relation: "relation",
	change: "change",
	containedShare: "contained_share",
	outsideWidthM: "outside_width_m",
	match: "match",
	widestDifferenceM: "widest_difference_m",
	claimedDifferenceM: "claimed_difference_m",
};

/** Where a target field is stored, given the crosswalk's weight basis. */
const targetColumn = (key: string, basis: string | null) => {
	if (key in EDGE_FIELDS) return EDGE_FIELDS[key]!;
	if (basis !== null) {
		if (key === "weight") return "weight";
		if (key === "sourceShare") return "source_share";
		if (key === "targetShare") return "target_share";
		if (key === (basis === "area" ? "overlapAreaM2" : "population"))
			return "overlap";
	}
	if (key === "sourceShare") return "check_source_share";
	if (key === "targetShare") return "check_target_share";
	if (key === "overlapAreaM2") return "overlap_area_m2";
	return undefined;
};

/** Edge columns stored as codes, each with the names it may hold. */
const EDGE_CODES = {
	relation: CROSSWALK_EDGE_RELATIONS,
	change: CROSSWALK_EDGE_CHANGES,
} as const;
const EDGE_COLUMNS = Object.keys(EDGE_CODES) as Array<keyof typeof EDGE_CODES>;
const CHECK_COLUMNS = [
	"contained_share",
	"outside_width_m",
	"match",
	"widest_difference_m",
	"claimed_difference_m",
	"check_source_share",
	"check_target_share",
	"overlap_area_m2",
];
const WEIGHT_COLUMNS = ["weight", "overlap", "source_share", "target_share"];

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
		"SELECT v.id, v.name, v.aliases, v.area_m2 AS areaM2, v.population FROM area a JOIN area_version v ON v.area_id = a.id WHERE a.code = ? AND a.geography_id = (SELECT g.id FROM area_release r JOIN geography g ON g.slug = r.geography WHERE r.id = ?) AND v.release_id = ?",
	);
	const readRelease = database.prepare(
		"SELECT a.code AS code, v.id AS id, v.area_m2 AS areaM2, v.population AS population FROM area_version v CROSS JOIN area a ON a.id = v.area_id WHERE v.release_id = ? AND a.geography_id = (SELECT g.id FROM area_release r JOIN geography g ON g.slug = r.geography WHERE r.id = ?)",
	);
	const add = addAreaVersion(database, ids);
	const updateFacts = database.prepare(
		"UPDATE area_version SET area_m2 = coalesce(area_m2, ?), population = coalesce(population, ?) WHERE id = ?",
	);
	const known = new Map<number, Map<string, KnownVersion>>();
	const versionsOf = (release: number) => {
		let versions = known.get(release);
		if (!versions) {
			versions = new Map();
			for (const row of readRelease.iterate(release, release))
				versions.set(row.code as string, {
					id: Number(row.id),
					areaM2: row.areaM2 as number | null,
					population: row.population as number | null,
				});
			known.set(release, versions);
		}
		return versions;
	};
	return (value: Endpoint, release: number, isSource: boolean) => {
		if (
			typeof value.code !== "string" ||
			!Array.isArray(value.labels) ||
			value.labels.some((label) => typeof label !== "string")
		)
			throw new Error(`Invalid crosswalk area ${release}/${value.code}`);
		const versions = versionsOf(release);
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
			if (value.areaM2 !== undefined || value.population !== undefined) {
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
		return { id: area.id };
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
	const basisOf = (entry: CrosswalkInventory["crosswalks"][number]) => {
		const weighting = entry.weighting as { status: string; basis?: string };
		if (weighting.status !== "provided") return null;
		if (!weighting.basis || !(weighting.basis in WEIGHT_BASES))
			throw new Error(
				`Crosswalk ${entry.id} has unknown weight basis ${weighting.basis}`,
			);
		return weighting.basis;
	};
	function* headers(database: DatabaseSync) {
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
		for (const [
			inventoryPosition,
			entry,
		] of inventory.crosswalks.entries()) {
			const { artifact } = read(entry);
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
			for (const key of Object.keys(artifact))
				if (!allowed.has(key))
					throw new Error(`Unknown crosswalk metadata field ${key}`);
			yield [
				ids.crosswalk.assign(entry.id),
				entry.id,
				inventoryPosition,
				position(entry.from),
				position(entry.to),
				entry.method,
				entry.quality,
				entry.relationshipPurpose ?? null,
				JSON.stringify(entry.weighting),
				basisOf(entry),
				artifact.provenance === undefined
					? null
					: JSON.stringify(artifact.provenance),
				artifact.validation === undefined
					? null
					: JSON.stringify(artifact.validation),
			];
		}
	}
	/**
	 * Every endpoint row, written in one pass over each artifact. Yields the
	 * sparse source rows; edges, weights and checks are inserted as
	 * they are read.
	 */
	function* sources(database: DatabaseSync) {
		const endpoint = areaEndpoints(database, ids);
		const insert = (table: string, count: number) =>
			database.prepare(
				`INSERT INTO ${table} VALUES (${Array.from({ length: count }, () => "?").join(", ")})`,
			);
		const addEdge = insert("crosswalk_edge", 3 + EDGE_COLUMNS.length);
		const addWeight = insert("crosswalk_weight", 4 + WEIGHT_COLUMNS.length);
		const addCheck = insert(
			"crosswalk_edge_check",
			3 + CHECK_COLUMNS.length,
		);
		const releases = database.prepare(
			"SELECT from_release_id AS source, to_release_id AS target, basis_id AS basis FROM crosswalk WHERE id = ?",
		);
		for (const entry of inventory.crosswalks) {
			const crosswalk = ids.crosswalk.assign(entry.id);
			const { artifact } = read(entry);
			const { source, target, basis } = releases.get(crosswalk) as {
				source: number;
				target: number;
				basis: string | null;
			};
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
				const from = endpoint(value, source, true);
				if (
					(value.areaM2 !== undefined && basis !== "area") ||
					(value.population !== undefined &&
						basis !== "population") ||
					(value.coverage !== undefined && basis === null)
				)
					throw new Error(
						`Crosswalk ${entry.id} has source facts outside its weight basis`,
					);
				const coverage = value.coverage as number | undefined;
				if (coverage !== undefined || record.targets.length === 0)
					yield [crosswalk, from.id, coverage ?? null];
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
					const columns: Record<string, SQLInputValue> = {};
					for (const [key, field] of Object.entries(value)) {
						if (key === "code" || key === "labels") continue;
						const column = targetColumn(key, basis);
						if (!column)
							throw new Error(
								`Unknown crosswalk endpoint field ${key}`,
							);
						if (field === null)
							throw new Error(
								`Crosswalk ${entry.id} has a null ${key}, which cannot be told from a missing one`,
							);
						columns[column] = field as SQLInputValue;
					}
					const to = endpoint(value, target, false);
					const key = [crosswalk, from.id, to.id];
					addEdge.run(
						...key,
						...EDGE_COLUMNS.map((column) =>
							columns[column] === undefined
								? null
								: codeOf<string>(
										EDGE_CODES[column],
										String(columns[column]),
									),
						),
					);
					if (basis !== null) {
						if (columns.weight === undefined)
							throw new Error(
								`Crosswalk ${entry.id} has a target without a weight`,
							);
						addWeight.run(
							...key,
							basis,
							...WEIGHT_COLUMNS.map(
								(column) => columns[column] ?? null,
							),
						);
					}
					if (CHECK_COLUMNS.some((column) => column in columns))
						addCheck.run(
							...key,
							...CHECK_COLUMNS.map(
								(column) => columns[column] ?? null,
							),
						);
				}
			}
		}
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
			rows: headers,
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
			indexes: [
				{
					name: "crosswalk_edge_to",
					columns: ["crosswalk_id", "to_version_id"],
				},
				// An area's edges across every crosswalk: the key leads with the
				// crosswalk.
				{ name: "crosswalk_edge_from", columns: ["from_version_id"] },
			],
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
				"match TEXT CHECK (match IN ('same-code', 'recoded'))",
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
