import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import { readDbfRecords } from "@uk-data-atlas/geometry/shapefile";
import { toWgs84Point } from "@uk-data-atlas/geography";
import { sha256Hex } from "../lib/hash.ts";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonSync } from "../lib/json.ts";
import {
	findSheetPath,
	parseSharedStrings,
	rowsToCsv,
	sheetRows,
	sourceDir,
} from "@uk-data-atlas/datasets";

/**
 * Download the small-area counts that crosswalk weights share between
 * postcodes (see pipeline/src/crosswalk-weights), each kept as published:
 *
 * - Census 2021 usual residents (TS001) and households (TS003) of every
 *   England and Wales output area, from the Nomis bulk download;
 * - the 2021 output areas' population weighted centroids (ONS Open Geography,
 *   V4), as longitude and latitude;
 * - Scotland's Census 2022 usual residents of every output area, with the 2022
 *   output areas' population weighted centroids (National Records of
 *   Scotland), converted from the British National Grid;
 * - Council Tax: stock of properties 2026 (HM Revenue and Customs, Valuation
 *   Office Agency), table CTSOP1.1: dwellings by LSOA;
 * - the 2022 output area to 2022 data zone lookup and the dwelling estimates
 *   of every 2022 data zone in 2025 (National Records of Scotland);
 * - Northern Ireland's Census 2021 households (MS-E01) and household spaces
 *   (MS-E04) of every 2021 data zone, with the data zones' population weighted
 *   centroids, converted from the Irish Grid (NISRA). Their residents are the
 *   CT0102 counts in census-2021-ni-data-zone.
 *
 * Each source folder gets the `meta.json` every source under data/ carries.
 */

const OGL = {
	name: "Open Government Licence v3.0",
	url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};
const NOMIS = "https://www.nomisweb.co.uk/output/census/2021";
const PWC_SERVICE =
	"https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/OA_December_2021_EW_PWC_V4/FeatureServer/0";
const NRS = "https://www.nrscotland.gov.uk";
const NRS_POPULATION = `${NRS}/media/owpknvgk/outputarea2022_usualresidentpopulation.csv`;
const NRS_HOUSEHOLDS =
	"https://ukds-ckan.s3.eu-west-1.amazonaws.com/2022/NRS/UV406/census_2022_UV406_Household_size_OA.csv";
const NRS_CENTROIDS = `${NRS}/media/gm4dvdsv/output-area-2022-pwc.zip`;
const NRS_OUTPUT_AREA_LOOKUP = `${NRS}/media/iz3evrqt/oa22_dz22_iz22.zip`;
const NRS_DWELLINGS = `${NRS}/media/43tfx3zo/dwelling-estimates-by-2022-data-zones-24-25.xlsx`;
const NRS_DWELLINGS_SHEET = "2025";
const NISRA = "https://www.nisra.gov.uk/system/files/statistics";
const NISRA_CENTROIDS = `${NISRA}/geography-census-2021-population-weighted-centroids-csv.zip`;
const NISRA_CENTROIDS_MEMBER =
	"census-2021-population-weighted-centroids-data-zone.csv";
const NISRA_HOUSEHOLDS = `${NISRA}/census-2021-ms-e01.xlsx`;
const NISRA_HOUSEHOLD_SPACES = `${NISRA}/census-2021-ms-e04.xlsx`;
const NISRA_SHEET = "DZ";
const CTSOP =
	"https://assets.publishing.service.gov.uk/media/6ab25147a9c3d267bcccecc1/CTSOP_1_1.zip";

export const WEIGHT_SOURCE_FILES = {
	residentsEw: sourceDir("census-2021-ts001", "census2021-ts001-oa.csv"),
	householdsEw: sourceDir("census-2021-ts003", "census2021-ts003-oa.csv"),
	centroidsEw: sourceDir(
		"population-weighted-centroids",
		"oa-2021-ew-v4/oa-2021-ew-pwc.csv",
	),
	residentsSc: sourceDir(
		"census-2022-scotland-output-area",
		"outputarea2022_usualresidentpopulation.csv",
	),
	householdsSc: sourceDir(
		"census-2022-scotland-output-area",
		"census_2022_UV406_Household_size_OA.csv",
	),
	outputAreaDataZoneSc: sourceDir(
		"census-2022-scotland-output-area",
		"OA22_DZ22_IZ22.csv",
	),
	centroidsSc: sourceDir(
		"population-weighted-centroids",
		"oa-2022-sc/oa-2022-sc-pwc.csv",
	),
	dwellingsEw: sourceDir("council-tax-stock", "2026/CTSOP1_1_2026_03_31.csv"),
	dwellingsSc: sourceDir(
		"dwelling-estimates-scotland",
		"2025/dwellings-data-zone-2022.csv",
	),
	residentsNi: sourceDir(
		"census-2021-ni-data-zone",
		"census2021-ct0102-data-zone.csv",
	),
	householdsNi: sourceDir(
		"census-2021-ni-data-zone-households",
		"census2021-ms-e01-data-zone.csv",
	),
	householdSpacesNi: sourceDir(
		"census-2021-ni-data-zone-households",
		"census2021-ms-e04-data-zone.csv",
	),
	centroidsNi: sourceDir(
		"population-weighted-centroids",
		"dz-2021-ni/dz-2021-ni-pwc.csv",
	),
	postcodeOutputAreas: "postcodes/onspd/<edition>/onspd-output-areas.csv.gz",
} as const;

const download = async (url: string) => {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0" },
	});
	if (!response.ok)
		throw new Error(`${response.status} ${response.statusText} for ${url}`);
	return Buffer.from(await response.arrayBuffer());
};

const unzipMember = (archive: Buffer, member: string) => {
	const directory = mkdtempSync(join(tmpdir(), "atlas-weight-source-"));
	try {
		const path = join(directory, "archive.zip");
		writeFileSync(path, archive);
		return execFileSync("unzip", ["-p", path, member], {
			maxBuffer: 1 << 30,
		});
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

const write = (root: string, path: string, content: string | Buffer) => {
	const target = join(root, "data/source", path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
	return sha256Hex(content);
};

const writeMeta = (root: string, directory: string, meta: object) =>
	write(
		root,
		join(directory, "meta.json"),
		`${JSON.stringify(meta, null, "\t")}\n`,
	);

/** Add a file to a table folder's existing meta.json, replacing an earlier entry. */
const addCensusFile = (
	root: string,
	directory: string,
	file: Record<string, string>,
) => {
	const path = join(root, "data/source", directory, "meta.json");
	const meta = readJsonSync(path) as {
		files: Array<Record<string, string>>;
	};
	meta.files = [
		...meta.files.filter((entry) => entry.path !== file.path),
		file,
	];
	writeFileSync(path, `${JSON.stringify(meta, null, "\t")}\n`);
};

/** The point records of a point shapefile as [x, y], in file order. */
const readPoints = (shp: Buffer) => {
	const points: Array<[number, number]> = [];
	let at = 100;
	while (at + 8 <= shp.length) {
		const length = shp.readInt32BE(at + 4) * 2;
		const type = shp.readInt32LE(at + 8);
		if (type !== 1) throw new Error(`Shape type ${type} is not a point`);
		points.push([shp.readDoubleLE(at + 12), shp.readDoubleLE(at + 20)]);
		at += 8 + length;
	}
	return points;
};

const fetchCensusOutputAreas = async (root: string, retrieved: string) => {
	for (const [table, key, title, description] of [
		[
			"ts001",
			"residentsEw",
			"Census 2021 usual residents by residence type",
			"",
		],
		["ts003", "householdsEw", "Census 2021 household composition", ""],
	] as const) {
		const archive = await download(`${NOMIS}/census2021-${table}.zip`);
		const csv = unzipMember(archive, `census2021-${table}-oa.csv`);
		const path = WEIGHT_SOURCE_FILES[key];
		const hash = write(root, path, csv);
		addCensusFile(root, dirname(path), {
			path: `census2021-${table}-oa.csv`,
			role: "source",
			sha256: hash,
			note: `188,880 2021 output areas. The OA file from the Nomis bulk download ${NOMIS}/census2021-${table}.zip, unchanged, retrieved ${retrieved}. ${title}${description}`,
		});
	}
};

const fetchEnglandWalesCentroids = async (root: string, retrieved: string) => {
	const rows = ["OA21CD,longitude,latitude"];
	for (let offset = 0; ; offset += 2000) {
		const query = new URLSearchParams({
			where: "1=1",
			outFields: "OA21CD",
			outSR: "4326",
			orderByFields: "OA21CD",
			resultOffset: String(offset),
			resultRecordCount: "2000",
			f: "json",
		});
		const response = await fetch(`${PWC_SERVICE}/query?${query}`);
		if (!response.ok)
			throw new Error(`${response.status} for ${PWC_SERVICE}`);
		const page = (await response.json()) as {
			features?: Array<{
				attributes: { OA21CD: string };
				geometry: { x: number; y: number };
			}>;
		};
		if (!page.features)
			throw new Error("The centroid service gave no features");
		for (const { attributes, geometry } of page.features)
			rows.push(`${attributes.OA21CD},${geometry.x},${geometry.y}`);
		if (page.features.length < 2000) break;
	}
	const path = WEIGHT_SOURCE_FILES.centroidsEw;
	const hash = write(root, path, `${rows.join("\n")}\n`);
	writeMeta(root, dirname(path), {
		id: "oa-2021-ew-v4",
		kind: "support",
		title: "Output Areas (December 2021) EW Population Weighted Centroids (V4)",
		description:
			"The population weighted centroid of every 2021 output area in England and Wales, as WGS 84 longitude and latitude.",
		publisher: "Office for National Statistics",
		sourceUrl: PWC_SERVICE,
		retrieved,
		temporalCoverage: "2021",
		spatialCoverage: {
			geography: "outputArea",
			vintage: 2021,
			countries: ["GB-ENG", "GB-WLS"],
		},
		licence: {
			...OGL,
			note: "Contains OS data © Crown copyright and database right. The ONS Open Geography Portal licence is https://www.ons.gov.uk/methodology/geography/licences.",
		},
		attribution: [
			"Source: Office for National Statistics licensed under the Open Government Licence v.3.0",
			"Contains OS data © Crown copyright and database right",
		],
		files: [
			{
				path: "oa-2021-ew-pwc.csv",
				role: "source",
				sha256: hash,
				note: `${rows.length - 1} centroids queried from the feature service with outSR=4326, one row per OA21CD.`,
			},
		],
	});
	return rows.length - 1;
};

export const fetchScotland = async (root: string, retrieved: string) => {
	const population = await download(NRS_POPULATION);
	const populationPath = WEIGHT_SOURCE_FILES.residentsSc;
	const populationHash = write(root, populationPath, population);
	const householdsHash = write(
		root,
		WEIGHT_SOURCE_FILES.householdsSc,
		await download(NRS_HOUSEHOLDS),
	);
	const lookupHash = write(
		root,
		WEIGHT_SOURCE_FILES.outputAreaDataZoneSc,
		unzipMember(
			await download(NRS_OUTPUT_AREA_LOOKUP),
			"OA22_DZ22_IZ22.csv",
		),
	);
	writeMeta(root, dirname(populationPath), {
		id: "census-2022-scotland-output-area",
		kind: "support",
		title: "Scotland's Census 2022 output area usual residents, households and data zones",
		description:
			"The usual resident population and the number of occupied household spaces (households, UV406 household size) of every 2022 output area in Scotland, with the data zone and intermediate zone each 2022 output area lies in.",
		publisher: "National Records of Scotland",
		sourceUrl:
			"https://www.nrscotland.gov.uk/publications/2022-census-geography-products",
		retrieved,
		temporalCoverage: "2022",
		spatialCoverage: {
			geography: "outputArea",
			vintage: 2022,
			countries: ["GB-SCT"],
		},
		licence: OGL,
		attribution: [
			"Source: National Records of Scotland. © Crown copyright",
		],
		files: [
			{
				path: "outputarea2022_usualresidentpopulation.csv",
				role: "source",
				sha256: populationHash,
				note: `${NRS_POPULATION}, unchanged.`,
			},
			{
				path: "census_2022_UV406_Household_size_OA.csv",
				role: "source",
				sha256: householdsHash,
				note: `Table UV406, household size, for 2022 output areas, as published by National Records of Scotland and mirrored by the UK Data Service: ${NRS_HOUSEHOLDS}, unchanged. The first column after the code is all occupied household spaces, the households; "-" is zero.`,
			},
			{
				path: "OA22_DZ22_IZ22.csv",
				role: "source",
				sha256: lookupHash,
				note: `OA22_DZ22_IZ22.csv from ${NRS_OUTPUT_AREA_LOOKUP}, unchanged: every 2022 output area lies wholly in one 2022 data zone.`,
			},
		],
	});
	const archive = await download(NRS_CENTROIDS);
	const base = "OutputArea2022_PWC/OutputArea2022_PWC";
	const points = readPoints(unzipMember(archive, `${base}.shp`));
	const directory = mkdtempSync(join(tmpdir(), "atlas-nrs-centroids-"));
	let codes: Array<Record<string, string>>;
	try {
		writeFileSync(
			join(directory, "oa.dbf"),
			unzipMember(archive, `${base}.dbf`),
		);
		codes = readDbfRecords(join(directory, "oa.dbf"));
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
	if (codes.length !== points.length)
		throw new Error("The centroid shapefile and table differ in length");
	const field = Object.keys(codes[0] ?? {}).find((name) =>
		/^(OutputArea2022|OA22CD|code)$/i.test(name),
	);
	if (!field) throw new Error("The centroid table has no output area code");
	const rows = ["OA22CD,longitude,latitude"];
	for (const [index, [x, y]] of points.entries()) {
		const [longitude, latitude] = toWgs84Point(
			[x, y],
			"EPSG:27700",
		).position;
		rows.push(`${codes[index]![field]},${longitude},${latitude}`);
	}
	const path = WEIGHT_SOURCE_FILES.centroidsSc;
	const hash = write(root, path, `${rows.join("\n")}\n`);
	writeMeta(root, dirname(path), {
		id: "oa-2022-sc",
		kind: "support",
		title: "Output Area 2022 Population Weighted Centroids (Scotland)",
		description:
			"The population weighted centroid of every 2022 output area in Scotland, as WGS 84 longitude and latitude.",
		publisher: "National Records of Scotland",
		sourceUrl:
			"https://www.nrscotland.gov.uk/publications/2022-census-geography-products",
		retrieved,
		temporalCoverage: "2022",
		spatialCoverage: {
			geography: "outputArea",
			vintage: 2022,
			countries: ["GB-SCT"],
		},
		licence: OGL,
		attribution: [
			"Source: National Records of Scotland. © Crown copyright",
		],
		files: [
			{
				path: "oa-2022-sc-pwc.csv",
				role: "source",
				sha256: hash,
				note: `${rows.length - 1} centroids read from ${NRS_CENTROIDS} (British National Grid) and converted to WGS 84.`,
			},
		],
	});
	return rows.length - 1;
};

const fetchDwellings = async (root: string, retrieved: string) => {
	const archive = await download(CTSOP);
	const csv = unzipMember(archive, "CTSOP_1_1/CTSOP1_1_2026_03_31.csv");
	const path = WEIGHT_SOURCE_FILES.dwellingsEw;
	const hash = write(root, path, csv);
	writeMeta(root, dirname(path), {
		id: "2026",
		kind: "support",
		title: "Council Tax: stock of properties 2026, CTSOP1.1",
		description:
			"Properties on the Council Tax valuation list in England and Wales at 31 March 2026, by Council Tax band, local authority, LSOA and MSOA. Counts are rounded to the nearest 10 and small counts are suppressed.",
		publisher: "Valuation Office Agency",
		sourceUrl:
			"https://www.gov.uk/government/statistics/council-tax-stock-of-properties-2026",
		retrieved,
		temporalCoverage: "2026-03-31",
		spatialCoverage: {
			geography: "lsoa",
			vintage: 2021,
			countries: ["GB-ENG", "GB-WLS"],
		},
		licence: OGL,
		attribution: [
			"Source: Valuation Office Agency licensed under the Open Government Licence v.3.0",
		],
		files: [
			{
				path: "CTSOP1_1_2026_03_31.csv",
				role: "source",
				sha256: hash,
				note: `CTSOP_1_1/CTSOP1_1_2026_03_31.csv from ${CTSOP}, unchanged.`,
			},
		],
	});
};

/**
 * Total dwellings of every 2022 data zone from the NRS workbook's 2025 sheet,
 * as `DataZone2022,dwellings`. Four rows of notes precede the header.
 */
/** The rows of one sheet of an xlsx workbook, as text. */
const readWorkbookSheet = (workbook: Buffer, sheet: string) => {
	const directory = mkdtempSync(join(tmpdir(), "atlas-weight-workbook-"));
	try {
		const path = join(directory, "workbook.xlsx");
		writeFileSync(path, workbook);
		const entry = (name: string) =>
			execFileSync("unzip", ["-p", path, name], {
				maxBuffer: 256 * 1024 * 1024,
			}).toString("utf8");
		return sheetRows(
			entry(
				findSheetPath(
					entry("xl/workbook.xml"),
					entry("xl/_rels/workbook.xml.rels"),
					sheet,
				),
			),
			parseSharedStrings(entry("xl/sharedStrings.xml")),
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

export const readScottishDwellingsSheet = (workbook: Buffer) => {
	const rows = readWorkbookSheet(workbook, NRS_DWELLINGS_SHEET);
	const header = rows.findIndex((row) => row[0] === "Data Zone code");
	if (header < 0)
		throw new Error(`Sheet ${NRS_DWELLINGS_SHEET} has no header row`);
	const total = rows[header]!.indexOf("Total number of dwellings");
	if (total < 0)
		throw new Error(
			`Sheet ${NRS_DWELLINGS_SHEET} has no total dwellings column`,
		);
	const out = [["DataZone2022", "dwellings"]];
	const seen = new Set<string>();
	for (const row of rows.slice(header + 1)) {
		const code = row[0]?.trim();
		if (!code || !/^S01\d{6}$/.test(code)) continue;
		const count = Number(row[total]);
		if (!Number.isInteger(count) || count < 0)
			throw new Error(`No usable dwelling count for ${code}`);
		if (seen.has(code)) throw new Error(`${code} appears twice`);
		seen.add(code);
		out.push([code, String(count)]);
	}
	if (seen.size === 0) throw new Error("No data zone dwellings read");
	return { csv: rowsToCsv(out), count: seen.size };
};

export const fetchScottishDwellings = async (
	root: string,
	retrieved: string,
) => {
	const { csv, count } = readScottishDwellingsSheet(
		await download(NRS_DWELLINGS),
	);
	const path = WEIGHT_SOURCE_FILES.dwellingsSc;
	const hash = write(root, path, csv);
	writeMeta(root, dirname(path), {
		id: "2025",
		kind: "support",
		title: "Dwelling estimates by 2022 data zone, 2025 (Scotland)",
		description:
			"The estimated total number of dwellings in every 2022 data zone in Scotland in 2025, from Council Tax records, published by National Records of Scotland in Small Area Statistics on Households and Dwellings 2025.",
		publisher: "National Records of Scotland",
		sourceUrl:
			"https://www.nrscotland.gov.uk/publications/small-area-statistics-on-households-and-dwellings-2025/",
		retrieved,
		temporalCoverage: "2025",
		spatialCoverage: {
			geography: "dataZone",
			vintage: 2022,
			countries: ["GB-SCT"],
		},
		licence: OGL,
		attribution: [
			"Source: National Records of Scotland. © Crown copyright",
		],
		files: [
			{
				path: "dwellings-data-zone-2022.csv",
				role: "source",
				sha256: hash,
				note: `The data zone code and "Total number of dwellings" of the ${count} data zones on sheet ${NRS_DWELLINGS_SHEET} of ${NRS_DWELLINGS}.`,
			},
		],
	});
	return count;
};

/**
 * One count of every Northern Ireland 2021 data zone from the "DZ" sheet of a
 * NISRA Census 2021 main statistics workbook: the first table's `column`. A
 * sheet may hold a second table of percentages below the first, after a blank
 * row; it is not read.
 */
export const readNiDataZoneSheet = (
	workbook: Buffer,
	column: string,
	name: string,
) => {
	const rows = readWorkbookSheet(workbook, NISRA_SHEET);
	const header = rows.findIndex(
		(row) => row[0] === "Geography" && row[1] === "Geography code",
	);
	if (header < 0) throw new Error(`Sheet ${NISRA_SHEET} has no header row`);
	const value = rows[header]!.indexOf(column);
	if (value < 0)
		throw new Error(`Sheet ${NISRA_SHEET} has no "${column}" column`);
	const out = [["DataZone2021", name]];
	const seen = new Set<string>();
	for (const row of rows.slice(header + 1)) {
		const code = row[1]?.trim();
		if (!code || !/^N20\d{6}$/.test(code)) break;
		const count = Number(row[value]);
		if (!Number.isInteger(count) || count < 0)
			throw new Error(`No usable ${name} count for ${code}`);
		if (seen.has(code)) throw new Error(`${code} appears twice`);
		seen.add(code);
		out.push([code, String(count)]);
	}
	if (seen.size === 0) throw new Error(`No data zone ${name} read`);
	return { csv: rowsToCsv(out), count: seen.size };
};

/** NISRA's data zone population weighted centroids, from the Irish Grid to WGS 84. */
export const readNiDataZoneCentroids = (csv: string) => {
	const [header, ...lines] = csv
		.replace(/^\uFEFF/, "")
		.trim()
		.split(/\r?\n/);
	if (header !== "DZ2021_code,DZ2021_name,X,Y")
		throw new Error("The data zone centroids have unexpected columns");
	const rows = ["DZ2021CD,longitude,latitude"];
	for (const line of lines) {
		const [code, , x, y] = line.split(",");
		const easting = Number(x);
		const northing = Number(y);
		if (
			!code ||
			!/^N20\d{6}$/.test(code) ||
			!Number.isFinite(easting) ||
			!Number.isFinite(northing)
		)
			throw new Error(`No usable data zone centroid in "${line}"`);
		const [longitude, latitude] = toWgs84Point(
			[easting, northing],
			"EPSG:29902",
		).position;
		rows.push(`${code},${longitude},${latitude}`);
	}
	return { csv: `${rows.join("\n")}\n`, count: rows.length - 1 };
};

export const fetchNorthernIreland = async (root: string, retrieved: string) => {
	const nisraAttribution = [
		"Source: Northern Ireland Statistics and Research Agency. © Crown copyright",
	];
	const spatialCoverage = {
		geography: "dataZone",
		vintage: 2021,
		countries: ["GB-NIR"],
	};
	const households = readNiDataZoneSheet(
		await download(NISRA_HOUSEHOLDS),
		"All households",
		"households",
	);
	const spaces = readNiDataZoneSheet(
		await download(NISRA_HOUSEHOLD_SPACES),
		"All household spaces",
		"householdSpaces",
	);
	const householdsHash = write(
		root,
		WEIGHT_SOURCE_FILES.householdsNi,
		households.csv,
	);
	const spacesHash = write(
		root,
		WEIGHT_SOURCE_FILES.householdSpacesNi,
		spaces.csv,
	);
	writeMeta(root, dirname(WEIGHT_SOURCE_FILES.householdsNi), {
		id: "census-2021-ni-data-zone-households",
		kind: "support",
		title: "Census 2021 households and household spaces by Northern Ireland Data Zone",
		description:
			"The number of households (MS-E01) and of household spaces (MS-E04) in every Northern Ireland 2021 Data Zone, as at Census Day, 21 March 2021. A household space is the accommodation a household occupies or could occupy, so all household spaces stand in for dwellings.",
		publisher: "Northern Ireland Statistics and Research Agency",
		sourceUrl:
			"https://www.nisra.gov.uk/publications/census-2021-main-statistics-housing-and-accommodation-tables",
		retrieved,
		temporalCoverage: "2021",
		spatialCoverage,
		licence: OGL,
		attribution: nisraAttribution,
		files: [
			{
				path: "census2021-ms-e01-data-zone.csv",
				role: "source",
				sha256: householdsHash,
				note: `The data zone code and "All households" of the ${households.count} data zones on sheet ${NISRA_SHEET} of ${NISRA_HOUSEHOLDS}.`,
			},
			{
				path: "census2021-ms-e04-data-zone.csv",
				role: "source",
				sha256: spacesHash,
				note: `The data zone code and "All household spaces" of the ${spaces.count} data zones in table MS-E04a on sheet ${NISRA_SHEET} of ${NISRA_HOUSEHOLD_SPACES}.`,
			},
		],
	});
	const centroids = readNiDataZoneCentroids(
		unzipMember(
			await download(NISRA_CENTROIDS),
			NISRA_CENTROIDS_MEMBER,
		).toString("utf8"),
	);
	const path = WEIGHT_SOURCE_FILES.centroidsNi;
	const hash = write(root, path, centroids.csv);
	writeMeta(root, dirname(path), {
		id: "dz-2021-ni",
		kind: "support",
		title: "Data Zone 2021 Population Weighted Centroids (Northern Ireland)",
		description:
			"The population weighted centroid of every 2021 data zone in Northern Ireland, as WGS 84 longitude and latitude.",
		publisher: "Northern Ireland Statistics and Research Agency",
		sourceUrl:
			"https://www.nisra.gov.uk/publications/census-2021-population-weighted-centroids-data-zones-and-super-data-zones",
		retrieved,
		temporalCoverage: "2021",
		spatialCoverage,
		licence: OGL,
		attribution: nisraAttribution,
		files: [
			{
				path: "dz-2021-ni-pwc.csv",
				role: "source",
				sha256: hash,
				note: `The ${centroids.count} centroids of ${NISRA_CENTROIDS_MEMBER} in ${NISRA_CENTROIDS}, converted from the Irish Grid (EPSG:29902) to WGS 84 through TM65 to WGS 84 (2), EPSG:1641.`,
			},
		],
	});
	return centroids.count;
};

export const fetchWeightSources = async (
	root: string,
	retrieved = new Date().toISOString().slice(0, 10),
) => {
	await fetchCensusOutputAreas(root, retrieved);
	const centroids = await fetchEnglandWalesCentroids(root, retrieved);
	const scottish = await fetchScotland(root, retrieved);
	await fetchDwellings(root, retrieved);
	await fetchScottishDwellings(root, retrieved);
	await fetchNorthernIreland(root, retrieved);
	return { centroids, scottish };
};

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const root = resolve(dirname(scriptPath), "../../..");
	if (!existsSync(join(root, "data/source", sourceDir("census-2021-ts001"))))
		throw new Error("Restore data/source first: pnpm data:download");
	const result = await fetchWeightSources(root);
	buildLog.info(
		`Fetched weight sources into ${repoPath(join(root, "data/source"))}: ${result.centroids} and ${result.scottish} output area centroids`,
	);
}
