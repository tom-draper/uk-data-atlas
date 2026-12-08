import { measure } from "../../../declaration/measures.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";
import type { OdsTableOptions } from "../../../data/spreadsheet/ods.ts";
import { sourceDir } from "../../../declaration/sources.ts";

const TABLE_NAME = "Table_4";

export const FUEL_POVERTY_SOURCE = sourceDir(
	"fuel-poverty",
	"fuel-poverty-2024.ods",
);

export const TABLE_OPTIONS: OdsTableOptions = {
	table: TABLE_NAME,
	label: "fuel-poverty",
	maxColumns: 8,
};

/** Reads the dataset's source files into payload parts, for the data build. */
export const readFuelPoverty = async ({
	odsTableRows,
}: DatasetReader): Promise<DirectPart[]> => {
	const records = new Map<string, DirectRecord>();
	await odsTableRows(
		FUEL_POVERTY_SOURCE,
		TABLE_OPTIONS,
		([code, name, , , , households, fuelPoor, rate]) => {
			if (!/^E01\d{6}$/.test(code!)) return;
			const numbers = [households, fuelPoor, rate].map(Number);
			if (!numbers.every(Number.isFinite)) return;
			records.set(code!, {
				code: code!,
				name,
				values: [
					"households",
					"fuel-poor-households",
					"fuel-poverty-rate",
				].map((measure, index) => ({
					measure,
					value: numbers[index]!,
				})),
			});
		},
	);
	return [{ key: "2024", records: [...records.values()] }];
};
