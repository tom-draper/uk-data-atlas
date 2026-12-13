import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import { sha256Hex } from "../lib/hash.ts";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Download a Scottish Government boundary shapefile from its ATOM feed into
 * data/source/boundaries, with the meta.json every source under data/
 * carries. The shapefile is kept as published, on the British National Grid,
 * and read directly by the pipeline, the same as the 2022 data zones.
 */

const OGL = {
	name: "Open Government Licence v3.0",
	url: "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

export type ScottishBoundarySource = {
	/** Directory under data/source/boundaries, such as `data-zone/2001-sc-bfc`. */
	directory: string;
	geography: string;
	vintage: number;
	url: string;
	title: string;
	description: string;
	temporalCoverage: string;
	/** What the published attribute table holds, for the source file's note. */
	attributes: string;
	/**
	 * The stem of the shapefile to keep when the archive holds several, such
	 * as the one clipped at mean high water beside the extent of the realm.
	 */
	shapefile?: string;
};

export const SCOTTISH_BOUNDARIES: ScottishBoundarySource[] = [
	{
		directory: "data-zone/2001-sc-bfc",
		geography: "dataZone",
		vintage: 2001,
		url: "https://maps.gov.scot/ATOM/shapefiles/SG_DataZoneBdry_2001.zip",
		title: "Data zones, 2001 (Scotland, full resolution, clipped)",
		description:
			"Data zones 2001, covering Scotland: 6,505 areas built from 2001 Census output areas, replaced by the 2011 data zones. Full resolution, clipped to the coastline, on the British National Grid (EPSG:27700). Only some councils named their data zones; the rest are named by their codes. Served by the API only; the map does not draw them.",
		temporalCoverage: "2001",
		attributes:
			"DZ_CODE, DZ_NAME (blank for most data zones), DZ_GAELIC, STDAREA_HA, Shape_Leng, Shape_Area.",
	},
	{
		directory: "intermediate-zone/2022-sc-bfc",
		geography: "intermediateZone",
		vintage: 2022,
		url: "https://maps.gov.scot/ATOM/shapefiles/SG_IntermediateZoneBdry_2022.zip",
		title: "Intermediate zones, 2022 (Scotland, full resolution, clipped)",
		description:
			"Intermediate zones 2022, covering Scotland, built from whole 2022 data zones and replacing the 2011 intermediate zones. Full resolution, clipped to the coastline, on the British National Grid (EPSG:27700). Served by the API only, which reads the shapefile itself; the map does not draw them.",
		temporalCoverage: "2022",
		attributes:
			"IZCode, IZName, TotPop2022, HHRes2022, HHCnt2022, StdAreaHa, StdAreaKM2, Shape_Leng, Shape_Area.",
		shapefile: "SG_IntermediateZoneBdry_2022_MHW",
	},
	{
		directory: "scottish-health-board/2019-sc-bfc",
		geography: "scottishHealthBoard",
		vintage: 2019,
		url: "https://maps.gov.scot/ATOM/shapefiles/SG_NHS_HealthBoards_2019.zip",
		title: "NHS health boards, 2019 (Scotland, full resolution, clipped)",
		description:
			"The 14 territorial NHS health boards in Scotland, on their 2019 boundaries. Each board is made up of whole council areas. Full resolution, clipped to the coastline, on the British National Grid (EPSG:27700). Served by the API only, which reads the shapefile itself; the map does not draw them.",
		temporalCoverage: "2019",
		attributes: "HBCode, HBName, Shape_Leng, Shape_Area.",
	},
	{
		directory: "health-and-social-care-partnership/2019-sc-bfc",
		geography: "healthAndSocialCarePartnership",
		vintage: 2019,
		url: "https://maps.gov.scot/ATOM/shapefiles/SG_HealthIntegrationAuthority_2019.zip",
		title: "Health and social care partnerships, 2019 (Scotland, full resolution, clipped)",
		description:
			"The 31 health integration authorities in Scotland, known as health and social care partnerships, on their 2019 boundaries. Each follows a single council area, except Clackmannanshire and Stirling, which share one. Full resolution, clipped to the coastline, on the British National Grid (EPSG:27700). Served by the API only, which reads the shapefile itself; the map does not draw them.",
		temporalCoverage: "2019",
		attributes: "HIACode, HIAName, Shape_Leng, Shape_Area.",
	},
];

const download = async (url: string) => {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0" },
	});
	if (!response.ok)
		throw new Error(`${response.status} ${response.statusText} for ${url}`);
	return Buffer.from(await response.arrayBuffer());
};

/** The archive's files by name, read from a temporary directory. */
const unzip = (archive: Buffer) => {
	const directory = mkdtempSync(join(tmpdir(), "atlas-scottish-boundary-"));
	try {
		const path = join(directory, "archive.zip");
		writeFileSync(path, archive);
		const out = join(directory, "out");
		execFileSync("unzip", ["-q", "-j", path, "-d", out]);
		return readdirSync(out)
			.sort()
			.map((name) => ({ name, content: readFileSync(join(out, name)) }));
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

export const fetchScottishBoundary = async (
	root: string,
	source: ScottishBoundarySource,
	retrieved: string,
) => {
	const files = unzip(await download(source.url)).filter(
		({ name }) =>
			!source.shapefile || name.startsWith(`${source.shapefile}.`),
	);
	const shapefile = files.filter(({ name }) => /\.shp$/i.test(name));
	if (shapefile.length !== 1)
		throw new Error(`${source.url} holds ${shapefile.length} shapefiles`);
	const directory = join(root, "data/source/boundaries", source.directory);
	rmSync(directory, { recursive: true, force: true });
	mkdirSync(join(directory, "shapefile"), { recursive: true });
	for (const { name, content } of files)
		writeFileSync(join(directory, "shapefile", name), content);
	const meta = {
		id: source.directory.split("/")[1],
		kind: "boundary",
		title: source.title,
		description: source.description,
		publisher: "Scottish Government",
		sourceUrl: source.url,
		retrieved,
		temporalCoverage: source.temporalCoverage,
		spatialCoverage: {
			geography: source.geography,
			vintage: source.vintage,
			countries: ["GB-SCT"],
		},
		licence: OGL,
		files: files.map(({ name, content }) =>
			/\.shp$/i.test(name)
				? {
						path: `shapefile/${name}`,
						role: "source",
						sha256: sha256Hex(content),
						note: `The published shapefile. Attributes: ${source.attributes}`,
					}
				: {
						path: `shapefile/${name}`,
						role: "reference",
						bytes: content.length,
						note: "Shapefile companion, needed to read the .shp.",
					},
		),
	};
	writeFileSync(
		join(directory, "meta.json"),
		`${JSON.stringify(meta, null, "\t")}\n`,
	);
	return directory;
};

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const root = resolve(dirname(scriptPath), "../../..");
	if (!existsSync(join(root, "data/source/boundaries")))
		throw new Error("Restore data/source first: pnpm data:download");
	const retrieved = new Date().toISOString().slice(0, 10);
	// Directories named on the command line limit the download to those
	// sources, so adding one does not refresh the others' snapshots.
	const only = process.argv.slice(2);
	for (const source of SCOTTISH_BOUNDARIES.filter(
		({ directory }) => only.length === 0 || only.includes(directory),
	)) {
		const directory = await fetchScottishBoundary(root, source, retrieved);
		buildLog.info(`Fetched ${source.url} into ${repoPath(directory)}`);
	}
}
