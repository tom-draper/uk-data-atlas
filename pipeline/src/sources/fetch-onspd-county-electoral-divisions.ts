import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import { csvFields } from "@uk-data-atlas/artifacts";
import { sourceDir } from "@uk-data-atlas/datasets";
import {
	createWriteStream,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { sha256FileHex } from "../lib/hash.ts";
import { POSTCODE_LOOKUP_PLACEMENTS } from "../crosswalk-weights/postcodeLookupPlacement.ts";
import { releaseKey } from "@uk-data-atlas/geography";

/**
 * Keep each English postcode's county electoral division of May 2017 from the
 * February 2018 ONS Postcode Directory, the first edition with a `ced` column.
 * ONS published no boundaries for these divisions, so this lookup places the
 * crosswalk weight atoms in them (crosswalk-weights/postcodeLookupPlacement.ts).
 * Only `pcds` and `ced` of rows in a division are kept, so no Northern Ireland
 * postcode, which has none, is stored.
 */
const ITEM = "44063437a31c4a068e4757ef50e20dc7";
const ARCHIVE_SIZE = 431_653_863;
const MEMBER = "Data/New Order/ONSPD_FEB_2018_UK.csv";
const SOURCE_URL = `https://www.arcgis.com/sharing/rest/content/items/${ITEM}/data`;

const target =
	POSTCODE_LOOKUP_PLACEMENTS[
		releaseKey("countyElectoralDivision", "2017-05-en-names")
	]!;

const writeLookup = async (archive: string, output: string) => {
	const unzip = spawn("unzip", ["-p", archive, MEMBER], {
		stdio: ["ignore", "pipe", "inherit"],
	});
	const exited = new Promise<number>((done, fail) => {
		unzip.on("error", fail);
		unzip.on("close", (code) => done(code ?? 1));
	});
	let kept = 0;
	const divisions = new Set<string>();
	const rows = async function* () {
		let postcode = -1;
		let division = -1;
		for await (const line of createInterface({ input: unzip.stdout })) {
			if (line === "") continue;
			const cells = csvFields(line);
			if (postcode === -1) {
				postcode = cells.indexOf("pcds");
				division = cells.indexOf("ced");
				if (postcode === -1 || division === -1)
					throw new Error(`${MEMBER} has no pcds or ced column`);
				yield "pcds,ced\n";
				continue;
			}
			const code = cells[division]!;
			// E99999999 and the other nations' pseudo codes: no division.
			if (!code.startsWith("E58")) continue;
			kept += 1;
			divisions.add(code);
			yield `${cells[postcode]},${code}\n`;
		}
	};
	await pipeline(
		Readable.from(rows()),
		createGzip(),
		createWriteStream(output),
	);
	const code = await exited;
	if (code !== 0) throw new Error(`unzip exited with ${code}`);
	if (kept === 0)
		throw new Error(`${MEMBER} placed no postcode in a division`);
	return { kept, divisions: divisions.size };
};

export const fetchOnspdCountyElectoralDivisions = async (
	repositoryRoot: string,
	retrieved = new Date().toISOString().slice(0, 10),
) => {
	const directory = join(repositoryRoot, "data/source", target.directory);
	mkdirSync(directory, { recursive: true });
	const scratch = mkdtempSync(join(tmpdir(), "atlas-onspd-ced-"));
	const archive = join(scratch, "ONSPD_FEB_2018_UK.zip");
	const output = join(directory, target.file);
	const pending = `${output}.${process.pid}.tmp`;
	const pendingMeta = join(directory, `meta.json.${process.pid}.tmp`);
	try {
		const response = await fetch(SOURCE_URL);
		if (!response.ok || !response.body)
			throw new Error(
				`${response.status} ${response.statusText} for ${SOURCE_URL}`,
			);
		await pipeline(
			Readable.fromWeb(response.body as never),
			createWriteStream(archive),
		);
		if (statSync(archive).size !== ARCHIVE_SIZE)
			throw new Error(`${SOURCE_URL}: expected ${ARCHIVE_SIZE} bytes`);
		const { kept, divisions } = await writeLookup(archive, pending);
		const meta = {
			id: "2017-05-en",
			kind: "lookup",
			title: "Postcode to county electoral division (May 2017) from the ONS Postcode Directory (February 2018)",
			description:
				"Each English postcode's county electoral division, as the February 2018 ONS Postcode Directory allocates it by grid reference, the first edition with a county electoral division column. The divisions are those of the May 2017 county council elections, which ONS published names and codes for but no boundaries.",
			publisher: "Office for National Statistics",
			sourceUrl: SOURCE_URL,
			retrieved,
			temporalCoverage: "2018-02",
			licence: {
				name: "Open Government Licence v3.0",
				url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
			},
			attribution: [
				"Contains OS data © Crown copyright and database right",
				"Contains Royal Mail data © Royal Mail copyright and database right",
				"Source: Office for National Statistics licensed under the Open Government Licence v.3.0",
			],
			files: [
				{
					path: target.file,
					role: "source",
					sha256: await sha256FileHex(pending),
					note: `pcds and ced of the ${kept} current and terminated postcodes in a county electoral division (${divisions} divisions).`,
				},
			],
		};
		renameSync(pending, output);
		writeFileSync(pendingMeta, `${JSON.stringify(meta, null, "\t")}\n`);
		renameSync(pendingMeta, join(directory, "meta.json"));
		return { directory, kept, divisions };
	} finally {
		rmSync(pending, { force: true });
		rmSync(pendingMeta, { force: true });
		rmSync(scratch, { recursive: true, force: true });
	}
};

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const { directory, kept, divisions } =
		await fetchOnspdCountyElectoralDivisions(
			resolve(dirname(scriptPath), "../../.."),
		);
	buildLog.info(
		`Kept ${kept} postcodes in ${divisions} county electoral divisions in ${repoPath(directory)}`,
	);
}
