import type { OdsTableOptions } from "../../../data/spreadsheet/ods.ts";
import type {
	DirectPart,
	DirectRecord,
} from "../../../declaration/statistics.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import { parseNullableNum } from "../../../helpers/parseNumber.ts";
import { mapUpperTierAuthorityCode } from "../../../data/new-datasets/authorityCode.ts";

/**
 * Buckinghamshire Council reports on the code of the county it replaced in
 * 2020, whose area it has.
 */
const RENAMED: Record<string, string> = { E10000002: "E06000060" };

/**
 * Local authority collected waste of 2024-25, from collection, unitary and
 * disposal authorities. Districts collect, counties dispose of what districts
 * collect and run the tips, and unitaries do both, so a county's figure covers
 * its districts' tonnes. Joint waste authorities, on E50 codes, have no area
 * in the atlas and are left out.
 */
const AUTHORITY_TYPES = new Set(["Collection", "Unitary", "Disposal"]);

export async function wasteStatisticsPart(
	readRows: (
		path: string,
		options: OdsTableOptions,
		visit: (row: readonly string[]) => void,
	) => Promise<void>,
): Promise<DirectPart[]> {
	const records = new Map<string, DirectRecord>();
	let rowIndex = 0;
	await readRows(
		sourceDir("waste", "LA_and_Regional_Spreadsheet_2024-25.ods"),
		{ table: "Table_1", label: "Table_1", maxColumns: 32 },
		(row) => {
			if (rowIndex++ < 4) return;
			const published = row[2]?.trim() ?? "";
			const code = RENAMED[published] ?? published;
			const total = parseNullableNum(row[6]) ?? null;
			const recycled = parseNullableNum(row[20]) ?? null;
			if (
				row[0] !== "2024-25" ||
				!AUTHORITY_TYPES.has(row[5] ?? "") ||
				!mapUpperTierAuthorityCode(code) ||
				total === null
			)
				return;
			records.set(code, {
				code,
				name: row[4]?.trim() || code,
				values: [
					{ measure: "collected-waste", value: total },
					...(recycled === null
						? []
						: [
								{
									measure: "household-waste-recycled",
									value: recycled,
								},
							]),
				],
			});
		},
	);
	return [{ key: "2025", records: [...records.values()] }];
}
