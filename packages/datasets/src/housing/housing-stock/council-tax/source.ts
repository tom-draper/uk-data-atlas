import { measure } from "../../../declaration/measures.ts";
import { mapAuthorityCode } from "../../../data/new-datasets/authorityCode.ts";
import { odsTableRows } from "../../../data/spreadsheet/ods.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import { parseNullableNum } from "../../../helpers/parseNumber.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";

/** Reads the dataset's source files into payload parts, for the data build. */
export const readCouncilTax = async ({
	odsContent,
}: DatasetReader): Promise<DirectPart[]> => {
	const rows = odsTableRows(
		await odsContent(sourceDir("council-tax", "Tables_1-9_2026-27.ods")),
		{ table: "Table_9", label: "Table_9", maxColumns: 16 },
	);
	const column = (rows[2] ?? []).indexOf("Band D");
	if (column < 0)
		throw new Error(
			"Could not find the Band D column in council-tax Table 9",
		);
	const records = new Map<string, DirectRecord>();
	for (const row of rows.slice(3)) {
		const code = row[1]?.trim() ?? "";
		const value = parseNullableNum(row[column]);
		if (!mapAuthorityCode(code) || value === null) continue;
		records.set(code, {
			code,
			name: row[2]?.trim() || code,
			values: [{ measure: "band-d-council-tax", value }],
		});
	}
	return [{ key: "2026", records: [...records.values()] }];
};
