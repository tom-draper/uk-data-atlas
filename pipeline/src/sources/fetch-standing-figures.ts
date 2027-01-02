import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { format } from "prettier";
import { buildLog, repoPath } from "@uk-data-atlas/atlas-db";
import {
	findSheetPath,
	parseSharedStrings,
	sheetRows,
} from "@uk-data-atlas/datasets";
import { isMainModule } from "../lib/entrypoint.ts";

/**
 * The national distributions of pay, taxed income and household wealth that
 * place one person among everyone else. They have no areas, so they are not
 * an atlas dataset: this writes them, unaltered but for rounding to whole
 * pounds, into the small file `@uk-data-atlas/datasets/standing` reads.
 *
 * When a new edition is out, change its address here and its years in
 * packages/datasets/src/standing/index.ts.
 */

const ONS = "https://www.ons.gov.uk/file?uri=";

const PAY_URL = `${ONS}/employmentandlabourmarket/peopleinwork/earningsandworkinghours/datasets/agegroupashetable6/2026provisional/ashetable62026provisional.zip`;
const WEALTH_URL = `${ONS}/peoplepopulationandcommunity/personalandhouseholdfinances/incomeandwealth/datasets/totalwealthwealthingreatbritain/july2006tojune2016andapril2014tomarch2022/totalwealthtables.xlsx`;
const WEALTH_SHEET = "Table 2.11";
const WEALTH_PERIOD = "April 2020 to March 2022";
const TAXPAYERS_URL =
	"https://assets.publishing.service.gov.uk/media/69f2082f0bb62e692c5d6e35/Table_3.1a_2324.ods";
const TAXPAYERS_SHEET = "Table_3_1a_before_tax";

const OUTPUT = "packages/datasets/src/standing/figures.json";

const PAY_PERCENTILES = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90];
const PAY_AGES = ["18-21", "22-29", "30-39", "40-49", "50-59", "60+"];
const WEALTH_AGES = ["16-24", "25-34", "35-44", "45-54", "55-64", "65+"];
const WEALTH_BANDS = 7;

const download = async (url: string) => {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0" },
	});
	if (!response.ok)
		throw new Error(`${response.status} ${response.statusText} for ${url}`);
	return Buffer.from(await response.arrayBuffer());
};

const unzip = (path: string, member: string) =>
	execFileSync("unzip", ["-p", path, member], {
		maxBuffer: 64 * 1024 * 1024,
	});

const readSheet = (path: string, name: string) => {
	const entry = (member: string) => unzip(path, member).toString("utf8");
	// The pay workbook keeps its text in the cells.
	const strings = "xl/sharedStrings.xml";
	const members = execFileSync("unzip", ["-Z1", path]).toString("utf8");
	return sheetRows(
		entry(
			findSheetPath(
				entry("xl/workbook.xml"),
				entry("xl/_rels/workbook.xml.rels"),
				name,
			),
		),
		members.includes(strings) ? parseSharedStrings(entry(strings)) : [],
	);
};

/** A published number. Suppressed figures ("x") stop the run. */
const numberOf = (cell: string | undefined, where: string) => {
	const value = Number((cell ?? "").replaceAll(",", "") || NaN);
	if (!Number.isFinite(value))
		throw new Error(`${where} is "${cell}", not a number`);
	return value;
};

const rising = (values: number[], where: string) => {
	if (values.some((value, index) => index > 0 && value < values[index - 1]!))
		throw new Error(`${where} does not rise`);
	return values;
};

/** Annual pay at each percentile, for everyone and each age group. */
export const payDistribution = (rows: readonly (readonly string[])[]) => {
	const header = rows.find((row) => row[0] === "Description");
	if (!header) throw new Error("The pay table has no header");
	const columns = PAY_PERCENTILES.map((percentile) => {
		const column = header.indexOf(
			percentile === 50 ? "Median" : String(percentile),
		);
		if (column < 0) throw new Error(`No ${percentile} percentile`);
		return column;
	});
	return Object.fromEntries(
		["All employees", ...PAY_AGES].map((label) => {
			const row = rows.find((row) => row[0]?.trim() === label);
			return [
				label === "All employees" ? "all" : label,
				rising(
					columns.map((column) =>
						Math.round(numberOf(row?.[column], `Pay, ${label}`)),
					),
					`Pay, ${label}`,
				),
			];
		}),
	);
};

/** The percentage of each age group in households of each band of wealth. */
export const wealthDistribution = (rows: readonly (readonly string[])[]) => {
	const start = rows.findIndex((row) => row[0]?.trim() === WEALTH_PERIOD);
	if (start < 0) throw new Error(`No wealth for ${WEALTH_PERIOD}`);
	const period = rows.slice(start);
	return Object.fromEntries(
		["All persons", ...WEALTH_AGES].map((label) => {
			const row = period.find((row) => row[1]?.trim() === label);
			const shares = Array.from({ length: WEALTH_BANDS }, (_, band) =>
				numberOf(row?.[band + 2], `Wealth, ${label}`),
			);
			const total = shares.reduce((sum, share) => sum + share, 0);
			if (Math.abs(total - 100) > 3)
				throw new Error(`Wealth, ${label} adds up to ${total}%`);
			return [label === "All persons" ? "all" : label, shares];
		}),
	);
};

/** Taxpayers' income at each percentile from 1 to 99, in the latest year. */
export const taxpayerDistribution = (content: string) => {
	const sheet = new RegExp(
		`<table:table [^>]*table:name="${TAXPAYERS_SHEET}"[\\s\\S]*?</table:table>`,
	).exec(content)?.[0];
	if (!sheet) throw new Error(`No ${TAXPAYERS_SHEET} sheet`);
	const points = new Map<string, number>();
	for (const [row] of sheet.matchAll(
		/<table:table-row[\s\S]*?<\/table:table-row>/g,
	)) {
		const cells = [...row.matchAll(/<text:p[\s\S]*?<\/text:p>/g)].map(
			([cell]) => cell.replace(/<[^>]*>/g, ""),
		);
		if (/^\d{1,2}$/.test(cells[0] ?? ""))
			points.set(
				cells[0]!,
				numberOf(cells.at(-1), `Percentile ${cells[0]}`),
			);
	}
	return rising(
		Array.from({ length: 99 }, (_, index) => {
			const point = points.get(String(index + 1));
			if (point === undefined) throw new Error(`No P${index + 1}`);
			return point;
		}),
		"Taxpayers' income",
	);
};

export const fetchStandingFigures = async (root: string) => {
	const [pay, wealth, taxpayers] = await Promise.all(
		[PAY_URL, WEALTH_URL, TAXPAYERS_URL].map(download),
	);
	const directory = mkdtempSync(join(tmpdir(), "atlas-standing-"));
	try {
		const save = (name: string, content: Buffer) => {
			const path = join(directory, name);
			writeFileSync(path, content);
			return path;
		};
		const workbook = save(
			"pay.xlsx",
			unzip(save("pay.zip", pay!), "*Table 6.7a*.xlsx"),
		);
		const figures = {
			pay: {
				percentiles: PAY_PERCENTILES,
				fullTime: payDistribution(readSheet(workbook, "Full-Time")),
				all: payDistribution(readSheet(workbook, "All")),
			},
			taxpayers: taxpayerDistribution(
				unzip(
					save("taxpayers.ods", taxpayers!),
					"content.xml",
				).toString("utf8"),
			),
			wealth: wealthDistribution(
				readSheet(save("wealth.xlsx", wealth!), WEALTH_SHEET),
			),
		};
		const output = join(root, OUTPUT);
		writeFileSync(
			output,
			await format(JSON.stringify(figures), {
				parser: "json",
				useTabs: true,
				tabWidth: 4,
			}),
		);
		return output;
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

if (isMainModule(import.meta.url)) {
	const output = await fetchStandingFigures(
		resolve(import.meta.dirname, "../../.."),
	);
	buildLog.info(`National distributions into ${repoPath(output)}`);
}
