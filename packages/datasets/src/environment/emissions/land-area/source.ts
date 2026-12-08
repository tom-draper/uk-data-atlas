import { measure } from "../../../declaration/measures.ts";
import { parseNum } from "../../../helpers/parseNumber.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";

/** Reads the dataset's source files into payload parts, for the data build. */
export const readLandArea = async (
	reader: DatasetReader,
): Promise<DirectPart[]> => {
	const records = new Map<string, DirectRecord>();
	await reader.csvRows(
		sourceDir("land-area", "sam-lad-2024-12.csv"),
		{},
		(row) => {
			const code = row["ladCode"]?.trim();
			if (!code) return;
			const value = (column: string, surface: string) => ({
				measure: "area",
				members: { surface },
				value: parseNum(row[column]),
			});
			records.set(code, {
				code,
				name: row["ladName"]?.trim() || "",
				values: [
					value("landHectares", "landHectares"),
					value("extentHectares", "extentHectares"),
					value("inlandWaterHectares", "inlandWaterHectares"),
				],
			});
		},
	);
	return [{ key: "2024", records: [...records.values()] }];
};
