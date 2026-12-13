import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import {
	findSheetPath,
	parseSharedStrings,
	sheetRows,
} from "@uk-data-atlas/datasets";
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
import { join, resolve } from "node:path";

/**
 * Northern Ireland's 80 district electoral areas, the groups of wards each
 * council elects by single transferable vote. OSNI publishes their boundaries
 * as drawn in 2012 and first used in 2014, but names them only, so each is
 * given its DEA2014 code from NISRA's data zone lookup, which places every
 * data zone in one district electoral area and one local government district.
 * The same workbook supplies the district electoral area to council lookup.
 *
 * The join is by name and must be exact: every OSNI name has to appear once
 * in the lookup, and every lookup area once in OSNI, or nothing is written.
 */

const OGL = {
	name: "Open Government Licence v3.0",
	url: "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

const BOUNDARY_URL =
	"https://admin.opendatani.gov.uk/dataset/02e0efc8-fa81-4b90-9213-a3da5934db0d/resource/fa6e390a-9150-4b47-8a8a-a78a9603914d/download/osni_open_data_largescale_boundaries_district_electoral_areas_2012.geojson";
const BOUNDARY_PAGE =
	"https://www.data.gov.uk/dataset/02e0efc8-fa81-4b90-9213-a3da5934db0d/osni-open-data-largescale-boundaries-district-electoral-areas-20129";
const LOOKUP_URL =
	"https://www.nisra.gov.uk/files/nisra/documents/2025-04/geography-data-zone-and-super-data-zone-lookups-v3.xlsx";
const LOOKUP_PAGE =
	"https://www.nisra.gov.uk/publications/census-2021-output-geography-information-papers";
const LOOKUP_SHEET = "SDZ2021_lookup";
const LOOKUP_FILE = "geography-data-zone-and-super-data-zone-lookups-v3.xlsx";

const RELEASE = "2012-ni";
const BOUNDARY_FILE = "DEA_2012_NI.geojson";
const MEMBERSHIP_RELEASE = "2014-ni";
const MEMBERSHIP_FILE = "DEA14_LGD14_NI_LU.geojson";

type Feature = {
	type: "Feature";
	properties: Record<string, unknown>;
	geometry: unknown;
};

type Area = { code: string; name: string; lgdCode: string; lgdName: string };

// OpenDataNI refuses requests without a browser user agent.
const download = async (url: string) => {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0" },
	});
	if (!response.ok)
		throw new Error(`${response.status} ${response.statusText} for ${url}`);
	return Buffer.from(await response.arrayBuffer());
};

const round = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(round)
		: typeof value === "number"
			? Math.round(value * 1e6) / 1e6
			: value;

/** The workbook's district electoral areas, each with its council. */
export const readDistrictElectoralAreas = (workbook: Buffer) => {
	const directory = mkdtempSync(join(tmpdir(), "atlas-nisra-lookup-"));
	try {
		const path = join(directory, "lookup.xlsx");
		writeFileSync(path, workbook);
		const entry = (name: string) =>
			execFileSync("unzip", ["-p", path, name], {
				maxBuffer: 64 * 1024 * 1024,
			}).toString("utf8");
		const sheet = findSheetPath(
			entry("xl/workbook.xml"),
			entry("xl/_rels/workbook.xml.rels"),
			LOOKUP_SHEET,
		);
		const [header, ...rows] = sheetRows(
			entry(sheet),
			parseSharedStrings(entry("xl/sharedStrings.xml")),
		);
		const column = (name: string) => {
			const index = header!.indexOf(name);
			if (index < 0)
				throw new Error(`${LOOKUP_SHEET} has no ${name} column`);
			return index;
		};
		const [code, name, lgdCode, lgdName] = [
			"DEA2014_code",
			"DEA2014_name",
			"LGD2014_code",
			"LGD2014_name",
		].map(column) as [number, number, number, number];
		const areas = new Map<string, Area>();
		for (const row of rows) {
			if (!row[code]) continue;
			const area = {
				code: row[code]!,
				name: row[name]!,
				lgdCode: row[lgdCode]!,
				lgdName: row[lgdName]!,
			};
			const seen = areas.get(area.name);
			if (
				seen &&
				(seen.code !== area.code || seen.lgdCode !== area.lgdCode)
			)
				throw new Error(
					`${area.name} has two codes or councils in ${LOOKUP_SHEET}`,
				);
			areas.set(area.name, area);
		}
		return areas;
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

/** Gives each OSNI area its NISRA code, failing on any unmatched name. */
export const keyDistrictElectoralAreas = (
	features: Feature[],
	areas: ReadonlyMap<string, Area>,
) => {
	const names = features.map((feature) =>
		String(feature.properties.FinalR_DEA),
	);
	const unmatched = names.filter((name) => !areas.has(name));
	const missing = [...areas.keys()].filter((name) => !names.includes(name));
	if (
		unmatched.length > 0 ||
		missing.length > 0 ||
		new Set(names).size !== names.length
	)
		throw new Error(
			`OSNI and NISRA district electoral areas differ: unmatched ${unmatched.join(", ") || "none"}; missing ${missing.join(", ") || "none"}`,
		);
	return features
		.map((feature) => {
			const area = areas.get(String(feature.properties.FinalR_DEA))!;
			return {
				type: "Feature" as const,
				properties: {
					DEA14CD: area.code,
					DEA14NM: area.name,
					LGD14CD: area.lgdCode,
					LGD14NM: area.lgdName,
				},
				geometry: round(feature.geometry),
			};
		})
		.sort((left, right) =>
			left.properties.DEA14CD.localeCompare(right.properties.DEA14CD),
		);
};

const writeJson = (path: string, value: unknown, indent?: string) =>
	writeFileSync(path, `${JSON.stringify(value, null, indent)}\n`);

export const fetchNiDistrictElectoralAreas = async (
	root: string,
	retrieved: string,
) => {
	const [published, workbook] = await Promise.all([
		download(BOUNDARY_URL),
		download(LOOKUP_URL),
	]);
	const { features } = JSON.parse(published.toString("utf8")) as {
		features: Feature[];
	};
	const keyed = keyDistrictElectoralAreas(
		features,
		readDistrictElectoralAreas(workbook),
	);

	const boundaryDirectory = join(
		root,
		"data/source/boundaries/district-electoral-area",
		RELEASE,
	);
	rmSync(boundaryDirectory, { recursive: true, force: true });
	mkdirSync(boundaryDirectory, { recursive: true });
	writeJson(join(boundaryDirectory, BOUNDARY_FILE), {
		type: "FeatureCollection",
		features: keyed,
	});
	writeJson(
		join(boundaryDirectory, "meta.json"),
		{
			id: RELEASE,
			kind: "boundary",
			title: "District electoral areas, 2012 (Northern Ireland, full resolution)",
			description:
				"The 80 district electoral areas of Northern Ireland, the groups of wards that elect its 11 councils, drawn in 2012 and first used at the 2014 local elections. OSNI's large-scale boundaries, in WGS84, with each area's DEA2014 code and council from NISRA's data zone lookup.",
			publisher: "Ordnance Survey of Northern Ireland",
			sourceUrl: BOUNDARY_PAGE,
			retrieved,
			temporalCoverage: "2014",
			spatialCoverage: {
				geography: "districtElectoralArea",
				vintage: 2012,
				countries: ["GB-NIR"],
			},
			licence: OGL,
			files: [
				{
					path: BOUNDARY_FILE,
					role: "source",
					sha256: sha256Hex(published),
					note: `Derived by pipeline/src/sources/fetch-ni-district-electoral-areas.ts from ${BOUNDARY_URL} (the sha256 is of that download), named only by FinalR_DEA. Each area is keyed by name to DEA14CD, DEA14NM, LGD14CD and LGD14NM from NISRA's ${LOOKUP_SHEET} sheet; coordinates rounded to six decimal places. ${keyed.length} features in DEA14CD order.`,
				},
			],
		},
		"\t",
	);

	const lookupDirectory = join(
		root,
		"data/source/core/lookups/district-electoral-area-to-local-authority",
		MEMBERSHIP_RELEASE,
	);
	rmSync(lookupDirectory, { recursive: true, force: true });
	mkdirSync(lookupDirectory, { recursive: true });
	writeFileSync(join(lookupDirectory, LOOKUP_FILE), workbook);
	writeJson(join(lookupDirectory, MEMBERSHIP_FILE), {
		type: "FeatureCollection",
		features: keyed.map(({ properties }) => ({
			type: "Feature",
			geometry: null,
			properties,
		})),
	});
	writeJson(
		join(lookupDirectory, "meta.json"),
		{
			id: MEMBERSHIP_RELEASE,
			kind: "lookup",
			title: "District electoral area to local government district, 2014 (Northern Ireland)",
			description:
				"Each of Northern Ireland's 80 district electoral areas with the local government district it lies in, from NISRA's Census 2021 data zone lookup. District electoral areas nest exactly in the 11 districts.",
			publisher: "Northern Ireland Statistics and Research Agency",
			sourceUrl: LOOKUP_PAGE,
			retrieved,
			temporalCoverage: "2014",
			licence: OGL,
			files: [
				{
					path: MEMBERSHIP_FILE,
					role: "source",
					note: `Derived by pipeline/src/sources/fetch-ni-district-electoral-areas.ts from the ${LOOKUP_SHEET} sheet of ${LOOKUP_FILE}, ${keyed.length} rows in DEA14CD order.`,
				},
				{
					path: LOOKUP_FILE,
					role: "reference",
					sha256: sha256Hex(workbook),
					note: `The published workbook, from ${LOOKUP_URL}.`,
				},
			],
		},
		"\t",
	);
	return { areas: keyed.length, boundaryDirectory, lookupDirectory };
};

if (isMainModule(import.meta.url)) {
	const root = resolve(import.meta.dirname, "../../..");
	if (!existsSync(join(root, "data/source/boundaries")))
		throw new Error("Restore data/source first: pnpm data:download");
	const { areas, boundaryDirectory, lookupDirectory } =
		await fetchNiDistrictElectoralAreas(
			root,
			new Date().toISOString().slice(0, 10),
		);
	buildLog.info(
		`${areas} district electoral areas into ${repoPath(boundaryDirectory)} and ${repoPath(lookupDirectory)}`,
	);
}
