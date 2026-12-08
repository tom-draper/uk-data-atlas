import type {
	DirectPart,
	DirectRecord,
} from "../../../declaration/statistics.ts";
import { parseCsv } from "../../../helpers/parseCsv.ts";
import { parseNum } from "../../../helpers/parseNumber.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import { type RegionalGdpTier, regionalGdpId, regionalGdpKey } from "./meta.ts";

export {
	REGIONAL_GDP_SOURCE,
	regionalGdpDescription,
	regionalGdpId,
	regionalGdpKey,
} from "./meta.ts";

type Tier = { file: string; boundaryType: RegionalGdpTier };

const TIERS: readonly Tier[] = [
	{ file: "gdp-itl1-1998-2023.csv", boundaryType: "itl1" },
	{ file: "gdp-itl2-1998-2023.csv", boundaryType: "itl2" },
	{ file: "gdp-itl3-1998-2023.csv", boundaryType: "itl3" },
];

/**
 * All three tiers, itl1 first, one part per tier and year. ONS restates the
 * whole 1998 series on January 2025 ITL codes with every release.
 */
export const regionalGdpStatisticsParts = async (
	read: (path: string) => Promise<string>,
): Promise<DirectPart[]> => {
	const parts: DirectPart[] = [];
	for (const { file, boundaryType } of TIERS) {
		const { data } = await parseCsv<Record<string, string>>(
			await read(sourceDir("regional-gdp", file)),
			{ header: true },
		);
		const byYear = new Map<number, Map<string, DirectRecord>>();
		for (const row of data) {
			const code = row["itlCode"]?.trim();
			const year = Number(row["year"]);
			if (!code || !Number.isFinite(year)) continue;
			const values: DirectRecord["values"] = [
				{ measure: "gva", value: parseNum(row["gvaMillionGbp"]!) },
				{ measure: "gdp", value: parseNum(row["gdpMillionGbp"]!) },
			];
			const records = byYear.get(year) ?? new Map<string, DirectRecord>();
			records.set(code, {
				code,
				name: row["itlName"]?.trim() || "",
				values,
			});
			byYear.set(year, records);
		}
		for (const [year, records] of [...byYear].sort(([a], [b]) => a - b))
			parts.push({
				key: regionalGdpKey(boundaryType, year),
				records: [...records.values()],
			});
	}
	return parts;
};
