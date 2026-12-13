import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import { sha256Hex } from "../lib/hash.ts";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
	createWriteStream,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { sourceDir } from "@uk-data-atlas/datasets";

/**
 * Download OS Open UPRN and keep how many addresses fall in each 50 metre
 * square of the British National Grid, which crosswalk weights share between
 * postcodes as the `addresses` measure (see pipeline/src/crosswalk-weights).
 *
 * The product holds a point for every Unique Property Reference Number in
 * Great Britain: 41.7 million in the December 2026 edition, 2.3 GB as CSV.
 * Counting them by 50 metre square keeps the file near the size of the
 * postcode directory while placing each address well within the spacing of
 * postcodes. Northern Ireland is not covered.
 */

const PRODUCT = "https://api.os.uk/downloads/v1/products/OpenUPRN/downloads";
const DOCS =
	"https://docs.os.uk/os-downloads/products/addresses-and-names-portfolio/os-open-uprn";
export const UPRN_CELL_METRES = 50;
export const UPRN_CELLS_FILE = "uprn-cells-50m.csv.gz";
export const UPRN_COLUMNS = "easting,northing,addresses";

type Download = {
	md5: string;
	size: number;
	url: string;
	format: string;
	area: string;
	fileName: string;
};

/** The square counts, ordered by northing then easting, as CSV lines. */
const countCells = async (archive: string, member: string) => {
	const unzip = spawn("unzip", ["-p", archive, member], {
		stdio: ["ignore", "pipe", "inherit"],
	});
	const exited = new Promise<number | null>((done) =>
		unzip.on("close", done),
	);
	// Squares are numbered row by row: no grid is 20,000 squares wide.
	const width = 20_000;
	const counts = new Map<number, number>();
	let header: string | undefined;
	let addresses = 0;
	for await (const line of createInterface({
		input: unzip.stdout,
		crlfDelay: Infinity,
	})) {
		if (header === undefined) {
			header = line.replace(/^﻿/, "");
			if (!header.startsWith("UPRN,X_COORDINATE,Y_COORDINATE,"))
				throw new Error(`${member} has unexpected columns: ${header}`);
			continue;
		}
		if (line === "") continue;
		const [, x, y] = line.split(",", 3);
		const easting = Number(x);
		const northing = Number(y);
		if (
			!Number.isFinite(easting) ||
			!Number.isFinite(northing) ||
			easting < 0 ||
			northing < 0
		)
			throw new Error(`${member} has no usable position in ${line}`);
		const key =
			Math.floor(northing / UPRN_CELL_METRES) * width +
			Math.floor(easting / UPRN_CELL_METRES);
		counts.set(key, (counts.get(key) ?? 0) + 1);
		addresses += 1;
	}
	if ((await exited) !== 0) throw new Error(`unzip failed on ${archive}`);
	const keys = Float64Array.from(counts.keys()).sort();
	const lines = [UPRN_COLUMNS];
	for (const key of keys) {
		const easting = (key % width) * UPRN_CELL_METRES;
		const northing = Math.floor(key / width) * UPRN_CELL_METRES;
		lines.push(`${easting},${northing},${counts.get(key)}`);
	}
	return { csv: `${lines.join("\n")}\n`, addresses, squares: keys.length };
};

export const fetchOsOpenUprn = async (
	root: string,
	retrieved = new Date().toISOString().slice(0, 10),
) => {
	const listing = await fetch(PRODUCT);
	if (!listing.ok) throw new Error(`${listing.status} for ${PRODUCT}`);
	const csv = ((await listing.json()) as Download[]).find(
		(entry) => entry.format === "CSV" && entry.area === "GB",
	);
	if (!csv) throw new Error(`${PRODUCT} lists no GB CSV download`);
	const edition = csv.fileName.match(/_(\d{4})(\d{2})_csv\.zip$/);
	if (!edition) throw new Error(`Unexpected file name ${csv.fileName}`);
	const version = `${edition[1]}-${edition[2]}`;
	const scratch = mkdtempSync(join(tmpdir(), "atlas-os-open-uprn-"));
	try {
		const archive = join(scratch, csv.fileName);
		const response = await fetch(csv.url);
		if (!response.ok || !response.body)
			throw new Error(`${response.status} for ${csv.url}`);
		const md5 = createHash("md5");
		await pipeline(
			Readable.fromWeb(response.body as ReadableStream<Uint8Array>),
			async function* (chunks) {
				for await (const chunk of chunks) {
					md5.update(chunk);
					yield chunk;
				}
			},
			createWriteStream(archive),
		);
		if (md5.digest("hex") !== csv.md5)
			throw new Error(`${csv.fileName} does not match its listed md5`);
		const member = csv.fileName.replace(/_csv\.zip$/, ".csv");
		const {
			csv: cells,
			addresses,
			squares,
		} = await countCells(archive, member);
		const directory = join(
			root,
			"data/source",
			sourceDir("os-open-uprn", version),
		);
		mkdirSync(directory, { recursive: true });
		const content = gzipSync(cells, { level: 9 });
		writeFileSync(join(directory, UPRN_CELLS_FILE), content);
		const meta = {
			id: version,
			kind: "support",
			title: `OS Open UPRN ${version}, addresses by 50 metre square`,
			description:
				"How many Unique Property Reference Numbers (addresses and other addressable objects) lie in each 50 metre square of the British National Grid. A square is named by its south-west corner.",
			publisher: "Ordnance Survey",
			sourceUrl: DOCS,
			retrieved,
			temporalCoverage: version,
			spatialCoverage: {
				countries: ["GB-ENG", "GB-WLS", "GB-SCT"],
			},
			licence: {
				name: "Open Government Licence v3.0",
				url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
				note: "OS OpenData, released under the Open Government Licence: http://os.uk/opendata/licence.",
			},
			attribution: [
				`Contains OS data © Crown copyright and database right ${edition[1]}`,
			],
			files: [
				{
					path: UPRN_CELLS_FILE,
					role: "source",
					sha256: sha256Hex(content),
					note: `${addresses} UPRNs counted into ${squares} squares from ${member} in ${csv.fileName} (${csv.url}, md5 ${csv.md5}). Columns: ${UPRN_COLUMNS}, in metres, ordered by northing then easting.`,
				},
			],
		};
		writeFileSync(
			join(directory, "meta.json"),
			`${JSON.stringify(meta, null, "\t")}\n`,
		);
		return { version, addresses, squares, directory };
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
};

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const root = resolve(dirname(scriptPath), "../../..");
	const result = await fetchOsOpenUprn(root);
	buildLog.info(
		`Fetched OS Open UPRN ${result.version} into ${repoPath(result.directory)}: ${result.addresses} addresses in ${result.squares} squares`,
	);
}
