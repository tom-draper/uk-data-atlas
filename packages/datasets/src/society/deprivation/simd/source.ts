import { sourceDir } from "../../../declaration/sources.ts";
import { parseCsv } from "../../../helpers/parseCsv.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";

type PublishedRanks = {
	rank: number;
	decile: number;
	quintile: number;
	councilAreaCode: string;
};

/**
 * The published rank, decile and quintile, and the data zone's council area
 * code, keyed by data zone code.
 *
 * These come from the Scottish Government's data zone lookup. The indicators
 * file carries no rank, and the index is not a weighted sum of indicators, so
 * nothing here is computed.
 */
export async function publishedSIMDRanks(
	lookupCsv: string,
): Promise<Map<string, PublishedRanks>> {
	const { data } = await parseCsv(lookupCsv, { header: true });
	const ranks = new Map<string, PublishedRanks>();
	for (const row of data) {
		const dzCode = row["DZ"]?.trim();
		if (!dzCode?.startsWith("S01")) continue;
		const rank = Number(row["SIMD2020v2_Rank"]);
		const decile = Number(row["SIMD2020v2_Decile"]);
		const quintile = Number(row["SIMD2020v2_Quintile"]);
		if (![rank, decile, quintile].every(Number.isInteger))
			throw new Error(`SIMD lookup: unreadable rank for ${dzCode}`);
		const councilAreaCode = row["LAcode"]?.trim() ?? "";
		if (!councilAreaCode.startsWith("S12"))
			throw new Error(`SIMD lookup: no council area code for ${dzCode}`);
		ranks.set(dzCode, { rank, decile, quintile, councilAreaCode });
	}
	return ranks;
}

/** Reads the dataset's source files into payload parts, for the data build. */
export const readSimd = async ({
	text,
	xlsxSheet,
}: DatasetReader): Promise<DirectPart[]> => {
	const lookup = await xlsxSheet(
		sourceDir("simd", "SIMD+2020v2+-+datazone+lookup+-+updated+2025.xlsx"),
		"SIMD 2020v2 DZ lookup data",
	);
	const { data } = await parseCsv<Record<string, string>>(
		await text(sourceDir("simd", "SIMD+2020v2+-+indicators.csv")),
		{ header: true },
	);
	const published = await publishedSIMDRanks(lookup);
	const records = new Map<string, DirectRecord>();
	for (const row of data) {
		const code = row.Data_Zone?.trim();
		if (!code || !code.startsWith("S")) continue;
		const ranks = published.get(code);
		if (!ranks)
			throw new Error(`SIMD lookup: no published rank for ${code}`);
		records.set(code, {
			code,
			name: row.Intermediate_Zone?.trim() || "",
			parents: {
				councilAreaCode: {
					code: ranks.councilAreaCode,
					name:
						row.Council_area?.trim() ||
						row.Council_Area?.trim() ||
						"",
				},
			},
			values: [
				{ measure: "simd-rank", value: ranks.rank },
				{ measure: "simd-quintile", value: ranks.quintile },
				{ measure: "simd-decile", value: ranks.decile },
			],
		});
	}
	return [{ key: "2020", records: [...records.values()] }];
};
