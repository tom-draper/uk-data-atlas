import { SOURCE_FIELDS } from "./crosswalkSourceFields.ts";
import { type SQLOutputValue } from "@uk-data-atlas/atlas-db";
import type { CrosswalkArtifact } from "./crosswalkTypes.ts";
import type { CrosswalkInventory } from "./crosswalkInventory.ts";
import { atlasDatabasePath } from "@uk-data-atlas/atlas-db";
import {
	CROSSWALK_EDGE_CHANGES,
	CROSSWALK_EDGE_RELATIONS,
	decodeSql,
	openBuildMetadata,
	openReadOnlyDatabase,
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

/** Edge columns stored as codes, each with the names it stands for. */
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

const canonicalLabels = (name: SQLOutputValue, aliases: SQLOutputValue) =>
	JSON.stringify([
		...(name ? [name] : []),
		...JSON.parse((aliases as string | null) ?? "[]"),
	]);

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

/** An endpoint in its crosswalk's field order, leaving out absent fields. */
const endpointOf = (
	order: string[],
	row: Values,
	column: (key: string) => string | undefined,
) => {
	const value: Record<string, unknown> = {};
	for (const key of order) {
		if (key === "code") value.code = row.code;
		else if (key === "labels")
			value.labels = JSON.parse(canonicalLabels(row.name, row.aliases));
		else {
			const field = row[column(key)!];
			if (field !== null && field !== undefined) value[key] = field;
		}
	}
	return value;
};

export const readSqliteCrosswalk = (
	repositoryRoot: string,
	expected: CrosswalkInventory["crosswalks"][number],
	databasePath = atlasDatabasePath(repositoryRoot),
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
		const id = row.id as number;
		const basis = row.basis_id as string | null;
		const sourceOrder = [
			"code",
			"labels",
			...(basis === "area"
				? ["areaM2", "coverage"]
				: basis === "population"
					? ["population", "coverage"]
					: []),
		];
		const targetOrder = [
			"code",
			"labels",
			"weight",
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
		const targets = new Map<number, object[]>();
		for (const target of database
			.prepare(
				`SELECT e.from_version_id, a.code, v.name, v.aliases, ${[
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
			let list = targets.get(from);
			if (!list) targets.set(from, (list = []));
			list.push(
				endpointOf(targetOrder, target, (key) =>
					targetColumn(key, basis),
				),
			);
		}
		const records = database
			.prepare(
				`SELECT v.id, a.code, v.name, v.aliases, v.area_m2, v.population, s.coverage
				FROM (SELECT from_version_id AS id FROM crosswalk_edge WHERE crosswalk_id = ?1
					UNION SELECT from_version_id FROM crosswalk_source WHERE crosswalk_id = ?1) x
				JOIN area_version v ON v.id = x.id
				JOIN area a ON a.id = v.area_id
				LEFT JOIN crosswalk_source s ON s.crosswalk_id = ?1 AND s.from_version_id = v.id
				ORDER BY a.code`,
			)
			.all(id)
			.map((source) => ({
				source: endpointOf(
					sourceOrder,
					source,
					(key) => SOURCE_FIELDS[key],
				),
				targets: targets.get(source.id as number) ?? [],
			}));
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
