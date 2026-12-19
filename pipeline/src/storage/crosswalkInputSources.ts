import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import type { SqliteTable } from "@uk-data-atlas/artifacts";
import { IdRegistries } from "../ids/idRegistries.ts";
import { weightingBases } from "@uk-data-atlas/relationships/crosswalk-columns";
import { SOURCES, sourceDir, sourceInput } from "@uk-data-atlas/datasets";
import { onspdEdition } from "../crosswalk-weights/atoms.ts";
import { postcodeLookupInput } from "../crosswalk-weights/postcodeLookupPlacement.ts";

/** Inputs used to construct postcode atoms, including their placement and counts. */
const postcodeAtomInputs = (root: string) => {
	const edition = relative(join(root, "data/source"), onspdEdition(root));
	return [
		`${edition}/onspd-permitted.csv.gz`,
		`${edition}/onspd-output-areas.csv.gz`,
	];
};

const populationAtomInputs = [
	sourceDir("census-2021-ts001", "census2021-ts001-oa.csv"),
	sourceDir(
		"census-2022-scotland-output-area",
		"outputarea2022_usualresidentpopulation.csv",
	),
];

export function weightInputPaths(root: string): string[] {
	return [
		...postcodeAtomInputs(root),
		...populationAtomInputs,
		sourceDir("census-2021-ts003", "census2021-ts003-oa.csv"),
		sourceDir(
			"census-2022-scotland-output-area",
			"census_2022_UV406_Household_size_OA.csv",
		),
		sourceDir(
			"population-weighted-centroids",
			"oa-2021-ew-v4/oa-2021-ew-pwc.csv",
		),
		sourceDir(
			"population-weighted-centroids",
			"oa-2022-sc/oa-2022-sc-pwc.csv",
		),
		sourceDir(
			"lookups",
			"output-area-to-lsoa/2021-12-ew/OA_LSOA_MSOA_EW_DEC_2021_LU_v3.geojson",
		),
		sourceDir("council-tax-stock", "2026/CTSOP1_1_2026_03_31.csv"),
		sourceDir("census-2022-scotland-output-area", "OA22_DZ22_IZ22.csv"),
		sourceDir(
			"dwelling-estimates-scotland",
			"2025/dwellings-data-zone-2022.csv",
		),
		sourceDir(
			"census-2021-ni-data-zone",
			"census2021-ct0102-data-zone.csv",
		),
		sourceDir(
			"census-2021-ni-data-zone-households",
			"census2021-ms-e01-data-zone.csv",
		),
		sourceDir(
			"census-2021-ni-data-zone-households",
			"census2021-ms-e04-data-zone.csv",
		),
		sourceDir(
			"population-weighted-centroids",
			"dz-2021-ni/dz-2021-ni-pwc.csv",
		),
		sourceDir("os-open-uprn", "2026-12/uprn-cells-50m.csv.gz"),
	];
}

/**
 * The postcode lookups that placed a postcode-overlap crosswalk's atoms in a
 * release with no boundaries, from the inputs its provenance records.
 */
export const postcodeLookupsOf = (provenance: unknown): string[] => {
	const inputs = (provenance as { inputs?: unknown } | null)?.inputs;
	if (!Array.isArray(inputs)) return [];
	return inputs.flatMap((input) => {
		const lookup =
			typeof input?.geometryInput === "string" &&
			input.geometryInput.startsWith("postcode-lookup:")
				? postcodeLookupInput(input.geography, input.boundaryRelease)
				: undefined;
		return lookup ? [lookup] : [];
	});
};

type Metadata = {
	publisher: string;
	sourceUrl: string;
	licence: { name: string; url?: string };
	attribution?: string[];
};
function metadataAbove(base: string, input: string): Metadata | undefined {
	let directory = dirname(join(base, input));
	while (directory.startsWith(`${base}/`)) {
		const path = join(directory, "meta.json");
		if (existsSync(path)) {
			const meta = JSON.parse(readFileSync(path, "utf8")) as Metadata;
			if (!meta.publisher || !meta.sourceUrl || !meta.licence?.name)
				throw new Error(`Incomplete source metadata: ${path}`);
			return meta;
		}
		directory = dirname(directory);
	}
}

/**
 * Weight inputs are placed paths (`core/census-2021-ts001/...`); provenance
 * inputs are logical ids (`census-2021-lsoa/...`). A source can share its name
 * with a theme folder, so try the path as written, then as a logical id.
 */
function inputMetadata(root: string, input: string): Metadata {
	const base = join(root, "data/source");
	const meta =
		metadataAbove(base, input) ??
		(Object.hasOwn(SOURCES, input.split("/")[0])
			? metadataAbove(base, sourceInput(input))
			: undefined);
	if (!meta) throw new Error(`No source metadata for ${input}`);
	return meta;
}

/** Source inputs used in population overlap and the postcode atom calculation. */
export function crosswalkInputSourceTables(
	root: string,
	ids: IdRegistries,
): Record<string, SqliteTable> {
	return {
		crosswalk_input_source: {
			strict: true,
			columns: [
				"input TEXT NOT NULL",
				"source_id INTEGER NOT NULL REFERENCES source(id)",
			],
			key: ["input"],
			rows: function* (db) {
				const needsAtoms = db
					.prepare(
						"SELECT 1 FROM crosswalk WHERE method = 'postcode-overlap' LIMIT 1",
					)
					.get();
				const hasAtoms = existsSync(
					join(root, "data/source/postcodes/onspd"),
				);
				const inputs = new Set(
					needsAtoms || hasAtoms ? weightInputPaths(root) : [],
				);
				for (const row of db
					.prepare("SELECT provenance FROM crosswalk")
					.iterate()) {
					const p =
						row.provenance === null
							? {}
							: JSON.parse(String(row.provenance));
					if (typeof p?.population?.input === "string")
						inputs.add(p.population.input);
					for (const lookup of postcodeLookupsOf(p))
						inputs.add(lookup);
				}
				const insert = db.prepare(
					"INSERT INTO source (id, publisher, url, licence, licence_url, citation) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET citation = coalesce(source.citation, excluded.citation)",
				);
				const associate = db.prepare(
					"INSERT OR IGNORE INTO source_licence VALUES (?, ?)",
				);
				for (const input of [...inputs].sort()) {
					const meta = inputMetadata(root, input);
					const id = ids.source.assign(
						JSON.stringify([
							meta.publisher,
							meta.sourceUrl,
							meta.licence.name,
						]),
					);
					insert.run(
						id,
						meta.publisher,
						meta.sourceUrl,
						meta.licence.name,
						meta.licence.url ?? null,
						meta.attribution?.join("\n") ?? null,
					);
					if (meta.licence.name === "Open Government Licence v3.0")
						associate.run(id, "ogl-3.0");
					else if (meta.licence.name === "Open Parliament Licence")
						associate.run(id, "open-parliament");
					else
						throw new Error(
							`Unclassified crosswalk input licence ${meta.licence.name}: ${input}`,
						);
					yield [input, id];
				}
			},
		},
		crosswalk_count_source: {
			strict: true,
			columns: [
				"crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id)",
				"input TEXT NOT NULL REFERENCES crosswalk_input_source(input)",
			],
			key: ["crosswalk_id", "input"],
			rows: function* (db) {
				let atoms: string[] | undefined;
				let postcodeInputs: string[] | undefined;
				for (const row of db
					.prepare(
						"SELECT id, method, weighting, provenance FROM crosswalk",
					)
					.iterate()) {
					const provenance =
						row.provenance === null
							? {}
							: JSON.parse(String(row.provenance));
					const inputs =
						row.method === "postcode-overlap"
							? [
									...(atoms ??= weightInputPaths(root)),
									...postcodeLookupsOf(provenance),
								]
							: row.method === "postcode-area-overlap"
								? [
										...(postcodeInputs ??=
											postcodeAtomInputs(root)),
										...(weightingBases(
											row.weighting === null
												? null
												: JSON.parse(
														String(row.weighting),
													),
										)?.includes("population")
											? populationAtomInputs
											: []),
									]
								: typeof provenance?.population?.input ===
									  "string"
									? [provenance.population.input]
									: [];
					for (const input of inputs) yield [row.id as number, input];
				}
			},
		},
	};
}
