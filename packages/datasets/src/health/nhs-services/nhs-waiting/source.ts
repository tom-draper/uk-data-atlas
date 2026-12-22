import { measure } from "../../../declaration/measures.ts";
import { LAD_TO_ICB } from "./ladToIcb.ts";
import { parseNum } from "../../../helpers/parseNumber.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";
import type { DirectPart } from "../../../declaration/statistics.ts";

/** A provider's count of pathways: the source leaves a cell blank for none. */
const pathways = (cell: string | undefined) =>
	cell?.trim() ? parseNum(cell) : 0;

/** Reads the dataset's source files into payload parts, for the data build. */
export const readNhsWaiting = async ({
	zipCsvRows,
}: DatasetReader): Promise<DirectPart[]> => {
	const totals = new Map<
		string,
		{ name: string; total: number; over18: number }
	>();
	let bands: string[] | undefined;
	await zipCsvRows(sourceDir("nhs-waiting", "rtt-mar-2026.zip"), (row) => {
		bands ??= Object.keys(row).filter((column) => {
			const match = column.match(
				/^Gt (\d+) To \d+ Weeks SUM 1$|^Gt (\d+) Weeks SUM 1$/,
			);
			return match !== null && Number(match[1] ?? match[2]) >= 18;
		});
		if (row["RTT Part Description"] !== "Incomplete Pathways") return;
		const code = (row["Provider Parent Org Code"] ?? "").trim();
		const name = (row["Provider Parent Name"] ?? "").trim();
		if (!code || !name) return;
		const current = totals.get(code) ?? {
			name,
			total: 0,
			over18: 0,
		};
		current.total += pathways(row["Total All"]);
		current.over18 += bands.reduce(
			(sum, column) => sum + pathways(row[column]),
			0,
		);
		totals.set(code, current);
	});
	if (!bands) return [];
	return [
		{
			key: "2026",
			records: [...totals]
				.filter(([, record]) => record.total !== 0)
				.map(([code, record]) => ({
					code,
					name: record.name,
					values: [
						{
							measure: "rtt-incomplete-pathways",
							value: record.total,
						},
						{
							measure: "rtt-incomplete-pathways-over-18-weeks",
							value: record.over18,
						},
					],
				})),
			relationships: { ladToIcb: LAD_TO_ICB },
		},
	];
};
