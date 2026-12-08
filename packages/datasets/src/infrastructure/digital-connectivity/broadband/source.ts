import { parseCsv } from "../../../helpers/parseCsv.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import { measure } from "../../../declaration/measures.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";

/** Reads the dataset's source files into payload parts, for the data build. */
export const readBroadband = async ({
	text,
}: DatasetReader): Promise<DirectPart[]> => {
	const { data } = await parseCsv<Record<string, string>>(
		await text(
			sourceDir("broadband", "202507_fixed_laua_coverage_r01.csv"),
		),
		{ header: true },
	);
	const parse = (v: string | undefined) => {
		if (!v || v === "N/A" || v === "-" || v === "..") return null;
		const n = parseFloat(v.replace(/,/g, "").replace(/%/, "").trim());
		return isNaN(n) ? null : n;
	};
	const records = new Map<string, DirectRecord>();
	for (const row of data) {
		const code = (row.laua ?? "").trim();
		const name = (row.laua_name ?? "").trim();
		if (!code || !name || !/^[EWSN][0-9]/.test(code)) continue;
		const fields = [
			["pctSuperfast", "SFBB availability (% premises)"],
			["pctUltrafast", "UFBB (100Mbit/s) availability (% premises)"],
			["pctFullFibre", "Full Fibre availability (% premises)"],
			["pctGigabit", "Gigabit availability (% premises)"],
		] as const;
		records.set(code, {
			code,
			name,
			values: [
				...fields.map(([key, column]) => ({
					measure: "broadband-availability",
					members: { "broadband-speed": key },
					value: parse(row[column]),
				})),
				{
					measure: "premises",
					value: parse(row["All Premises"]),
				},
			],
		});
	}
	return [{ key: "2025", records: [...records.values()] }];
};
