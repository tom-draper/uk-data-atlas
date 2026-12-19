import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { csvRecords } from "@uk-data-atlas/artifacts";
import {
	buildWeightAtoms,
	onspdEdition,
	readColumn,
	readPostcodeRows,
	type AddressSquares,
	type OutputAreaCounts,
	type WeightAtoms,
} from "./atoms.ts";
import { readJsonSync } from "../lib/json.ts";
import { sourceDir, type SourceName } from "@uk-data-atlas/datasets";

/**
 * The held counts, centroids and postcodes the atoms are made of, read from
 * data/source. Every stage that needs atoms reads them here, so each builds
 * the same ones.
 */

const OUTPUT_AREA_LSOA_LOOKUP = sourceDir(
	"lookups",
	"output-area-to-lsoa/2021-12-ew/OA_LSOA_MSOA_EW_DEC_2021_LU_v3.geojson",
);

/**
 * Households of each Scottish output area from table UV406: the first column
 * after the code is all occupied household spaces, and "-" is zero.
 */
export const readScottishHouseholds = (path: string) => {
	const rows = csvRecords(readFileSync(path, "utf8").replace(/^﻿/, ""));
	const header = rows.findIndex(
		(row) => row[0] === "" && row[1] === "All occupied household spaces",
	);
	if (header < 0) throw new Error(`${path} has no household size table`);
	const households = new Map<string, number>();
	for (const row of rows.slice(header + 1)) {
		const code = row[0]?.trim();
		// Notes follow the table.
		if (!code || !/^S\d{8}$/.test(code)) continue;
		const count = row[1] === "-" ? 0 : Number(row[1]);
		if (!Number.isFinite(count) || count < 0)
			throw new Error(`${path} has no usable count for ${code}`);
		if (households.has(code))
			throw new Error(`${path} counts ${code} twice`);
		households.set(code, count);
	}
	return households;
};

export const readOutputAreaCounts = (root: string): OutputAreaCounts => {
	const source = (path: string) => join(root, "data/source", path);
	const census = (table: string, column: string) =>
		readColumn(
			source(
				sourceDir(
					`census-2021-${table}` as SourceName,
					`census2021-${table}-oa.csv`,
				),
			),
			"geography code",
			column,
		);
	const scotland = sourceDir("census-2022-scotland-output-area");
	const population = census(
		"ts001",
		"Residence type: Total; measures: Value",
	);
	const households = census(
		"ts003",
		"Household composition: Total; measures: Value",
	);
	for (const [code, count] of readColumn(
		source(`${scotland}/outputarea2022_usualresidentpopulation.csv`),
		"OutputArea2022",
		"UsualResidentPopulation",
	))
		population.set(code, count);
	for (const [code, count] of readScottishHouseholds(
		source(`${scotland}/census_2022_UV406_Household_size_OA.csv`),
	))
		households.set(code, count);
	// Northern Ireland publishes no open postcode or output area counts to
	// place, so each 2021 data zone stands as one area.
	for (const [code, count] of readColumn(
		source(
			sourceDir(
				"census-2021-ni-data-zone",
				"census2021-ct0102-data-zone.csv",
			),
		),
		"Data Zone code",
		"Usual resident population",
	))
		population.set(code, count);
	for (const [code, count] of readColumn(
		source(
			sourceDir(
				"census-2021-ni-data-zone-households",
				"census2021-ms-e01-data-zone.csv",
			),
		),
		"DataZone2021",
		"households",
	))
		households.set(code, count);
	const centroids = new Map<string, readonly [number, number]>();
	for (const [path, column] of [
		[
			sourceDir(
				"population-weighted-centroids",
				"oa-2021-ew-v4/oa-2021-ew-pwc.csv",
			),
			"OA21CD",
		],
		[
			sourceDir(
				"population-weighted-centroids",
				"oa-2022-sc/oa-2022-sc-pwc.csv",
			),
			"OA22CD",
		],
		[
			sourceDir(
				"population-weighted-centroids",
				"dz-2021-ni/dz-2021-ni-pwc.csv",
			),
			"DZ2021CD",
		],
	] as const) {
		const lines = readFileSync(source(path), "utf8").trim().split("\n");
		if (lines[0] !== `${column},longitude,latitude`)
			throw new Error(`${path} has unexpected columns`);
		for (const line of lines.slice(1)) {
			const [code, longitude, latitude] = line.split(",");
			centroids.set(code!, [Number(longitude), Number(latitude)]);
		}
	}
	const lookup = readJsonSync(source(OUTPUT_AREA_LSOA_LOOKUP)) as {
		features: Array<{ properties: { OA21CD: string; LSOA21CD: string } }>;
	};
	// Dwellings are counted by LSOA in England and Wales and by data zone in
	// Scotland: each output area lies wholly in one of either. Northern
	// Ireland's are its data zones' household spaces, each its own group.
	const lsoaOf = new Map(
		lookup.features.map(({ properties }) => [
			properties.OA21CD,
			properties.LSOA21CD,
		]),
	);
	if (lsoaOf.size === 0)
		throw new Error("No output area to LSOA lookup to split dwellings by");
	const dataZones = csvRecords(
		readFileSync(source(`${scotland}/OA22_DZ22_IZ22.csv`), "utf8").replace(
			/^\uFEFF/,
			"",
		),
	);
	if (dataZones[0]?.[0] !== "OA22" || dataZones[0]?.[1] !== "DZ22")
		throw new Error(
			"The output area to data zone lookup has unexpected columns",
		);
	for (const [outputArea, dataZone] of dataZones.slice(1))
		if (outputArea && dataZone) lsoaOf.set(outputArea, dataZone);
	const dwellings = readColumn(
		source(sourceDir("council-tax-stock", "2026/CTSOP1_1_2026_03_31.csv")),
		"ecode",
		"all_properties",
		{
			skipUnusable: true,
			only: { column: "geography", value: "LSOA" },
		},
	);
	for (const [code, count] of readColumn(
		source(
			sourceDir(
				"dwelling-estimates-scotland",
				"2025/dwellings-data-zone-2022.csv",
			),
		),
		"DataZone2022",
		"dwellings",
	))
		dwellings.set(code, count);
	for (const [code, count] of readColumn(
		source(
			sourceDir(
				"census-2021-ni-data-zone-households",
				"census2021-ms-e04-data-zone.csv",
			),
		),
		"DataZone2021",
		"householdSpaces",
	)) {
		dwellings.set(code, count);
		lsoaOf.set(code, code);
	}
	return {
		population,
		households,
		dwellings,
		lsoaOf,
		centroids,
	};
};

/** OS Open UPRN, counted by 50 metre square (pipeline/src/sources/fetch-os-open-uprn.ts). */
export const ADDRESS_SQUARES = sourceDir(
	"os-open-uprn",
	"2026-12/uprn-cells-50m.csv.gz",
);

export const readAddressSquares = (path: string): AddressSquares => {
	const lines = gunzipSync(readFileSync(path)).toString("utf8").split("\n");
	if (lines[0] !== "easting,northing,addresses")
		throw new Error(`${path} has unexpected columns`);
	const count = lines.length - 1 - (lines.at(-1) === "" ? 1 : 0);
	const squares: AddressSquares = {
		size: 50,
		easting: new Float64Array(count),
		northing: new Float64Array(count),
		addresses: new Float64Array(count),
	};
	for (let at = 0; at < count; at += 1) {
		const [easting, northing, addresses] = lines[at + 1]!.split(",");
		squares.easting[at] = Number(easting);
		squares.northing[at] = Number(northing);
		squares.addresses[at] = Number(addresses);
		if (!(squares.addresses[at]! > 0))
			throw new Error(`${path} line ${at + 2} has no usable count`);
	}
	return squares;
};

export const readWeightAtoms = (root: string): Promise<WeightAtoms> =>
	buildWeightAtoms(
		readOutputAreaCounts(root),
		readPostcodeRows(onspdEdition(root)),
		2_800_000,
		readAddressSquares(join(root, "data/source", ADDRESS_SQUARES)),
	);
