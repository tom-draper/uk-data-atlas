import { sourceDir } from "../../../declaration/sources.ts";
import { pick } from "../../../helpers/pick.ts";
import { findHeaderLine, parseCsv } from "../../../helpers/parseCsv.ts";
import { parseNum } from "../../../helpers/parseNumber.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";
import { odsTableRows } from "../../../data/spreadsheet/ods.ts";

export const LOCAL_AUTHORITY_CODES: Record<string, string> = {
	"Isle of Anglesey": "W06000001",
	Gwynedd: "W06000002",
	Conwy: "W06000003",
	Denbighshire: "W06000004",
	Flintshire: "W06000005",
	Wrexham: "W06000006",
	Ceredigion: "W06000008",
	Pembrokeshire: "W06000009",
	Carmarthenshire: "W06000010",
	Swansea: "W06000011",
	"Neath Port Talbot": "W06000012",
	Bridgend: "W06000013",
	"Vale of Glamorgan": "W06000014",
	Cardiff: "W06000015",
	"Rhondda Cynon Taf": "W06000016",
	Caerphilly: "W06000018",
	"Blaenau Gwent": "W06000019",
	Torfaen: "W06000020",
	Monmouthshire: "W06000021",
	Newport: "W06000022",
	Powys: "W06000023",
	"Merthyr Tydfil": "W06000024",
};

/**
 * The published overall rank and decile, keyed by LSOA code.
 *
 * These come from the Welsh Government's ranks workbook, not from sorting the
 * scores: the scores sheet rounds to one decimal place, and re-ranking it
 * disagrees with the published rank for most LSOAs.
 */
export function publishedWIMDRanks(
	ranksContentXml: string,
): Map<string, { rank: number; decile: number }> {
	const ranks = new Map<string, { rank: number; decile: number }>();
	for (const row of odsTableRows(ranksContentXml, {
		table: "Deciles_quintiles_quartiles",
		label: "wimd ranks",
		maxColumns: 8,
	})) {
		const [lsoaCode, , , rank, decile] = row;
		if (!lsoaCode?.startsWith("W01")) continue;
		const parsedRank = Number(rank);
		const parsedDecile = Number(decile);
		if (!Number.isInteger(parsedRank) || !Number.isInteger(parsedDecile))
			throw new Error(
				`WIMD ranks: unreadable rank or decile for ${lsoaCode}`,
			);
		ranks.set(lsoaCode, { rank: parsedRank, decile: parsedDecile });
	}
	return ranks;
}

/**
 * ONS mid-2017 population by LSOA code, from the Nomis extract beside the
 * scores. WIMD publishes no population of its own, and a group's average score
 * is weighted by it.
 */
export function welshLSOAPopulations(csv: string): Map<string, number> {
	const populations = new Map<string, number>();
	for (const line of csv.split(/\r?\n/).slice(1)) {
		if (!line.trim()) continue;
		const cells = line.split(",").map((cell) => cell.replace(/"/g, ""));
		const code = cells[1];
		const population = Number(cells.at(-1));
		if (!code?.startsWith("W01") || !Number.isInteger(population))
			throw new Error(`WIMD population: unreadable row "${line}"`);
		populations.set(code, population);
	}
	return populations;
}

/** Reads the dataset's source files into payload parts, for the data build. */
export const readWimd = async ({
	text,
	odsContent,
}: DatasetReader): Promise<DirectPart[]> => {
	const published = publishedWIMDRanks(
		await odsContent(
			sourceDir(
				"wimd",
				"welsh-index-multiple-deprivation-2019-index-and-domain-ranks-by-small-area.ods",
			),
		),
	);
	const populations = welshLSOAPopulations(
		await text(sourceDir("wimd", "wales-lsoa-population-mid-2017.csv")),
	);
	const csv = await text(sourceDir("wimd", "wimd2019.csv"));
	const { data } = await parseCsv<Record<string, string>>(csv, {
		header: true,
		skipLines: findHeaderLine(csv, "LSOA code"),
	});
	const records = new Map<string, DirectRecord>();
	for (const raw of data) {
		const row = Object.fromEntries(
			Object.entries(raw).map(([key, value]) => [key.trim(), value]),
		);
		const code = pick(
			row,
			"LSOA code",
			"LSOA Code",
			"lsoa_code",
			"LSOA_Code",
			"lsoaCode",
		);
		if (!code || !code.startsWith("W")) continue;
		const name = pick(
			row,
			"LSOA name",
			"LSOA Name",
			"lsoa_name",
			"LSOA_Name",
			"lsoaName",
		);
		const parentName = pick(
			row,
			"Local Authority name",
			"Local Authority Name",
			"Local Authority",
			"la_name",
			"LA_Name",
		);
		const rank = published.get(code);
		if (!rank) throw new Error(`WIMD ranks: no published rank for ${code}`);
		const population = populations.get(code);
		if (population === undefined)
			throw new Error(`WIMD population: no estimate for ${code}`);
		records.set(code, {
			code,
			name,
			parents: {
				ladCode: {
					code: LOCAL_AUTHORITY_CODES[parentName] || "",
					name: parentName,
				},
			},
			values: [
				{
					measure: "wimd-score",
					value: parseNum(
						pick(
							row,
							"WIMD 2019",
							"WIMD 2019 Score",
							"WIMD Score",
							"wimd_score",
							"Score",
						),
					),
				},
				{ measure: "wimd-rank", value: rank.rank },
				{ measure: "wimd-decile", value: rank.decile },
				{ measure: "population", value: population },
			],
		});
	}
	return [{ key: "2019", records: [...records.values()] }];
};
