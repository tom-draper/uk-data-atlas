import { parseCsv } from "../../../helpers/parseCsv.ts";
import { parseNum, parseNumInt } from "../../../helpers/parseNumber.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import { EDITIONS, type Edition } from "./editions.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";

const parseEdition = async (
	text: (path: string) => Promise<string>,
	edition: Edition,
): Promise<DirectRecord[]> => {
	const { file, lsoa, lad, population } = EDITIONS[edition];
	const { data } = await parseCsv(await text(sourceDir("imd", file)), {
		header: true,
	});
	const records = new Map<string, DirectRecord>();
	for (const row of data) {
		const code = row[lsoa.code]?.trim();
		if (!code || !code.startsWith("E")) continue;
		const score = (column: string) => parseNum(row[column]);
		const domain = (member: string, column: string) => ({
			measure: "imd-domain-score",
			members: { "deprivation-domain": member },
			value: score(column),
		});
		records.set(code, {
			code,
			name: row[lsoa.name]?.trim() || "",
			parents: {
				[lad.parent]: {
					code: row[lad.code]?.trim() || "",
					name: row[lad.name]?.trim() || "",
				},
			},
			values: [
				{
					measure: "imd-score",
					value: score("Index of Multiple Deprivation (IMD) Score"),
				},
				{
					measure: "imd-rank",
					value: parseNumInt(
						row[
							"Index of Multiple Deprivation (IMD) Rank (where 1 is most deprived)"
						],
					),
				},
				{
					measure: "imd-decile",
					value: parseNumInt(
						row[
							"Index of Multiple Deprivation (IMD) Decile (where 1 is most deprived 10% of LSOAs)"
						],
					),
				},
				{ measure: "population", value: parseNumInt(row[population]) },
				domain("incomeScore", "Income Score (rate)"),
				domain("employmentScore", "Employment Score (rate)"),
				domain(
					"educationScore",
					"Education, Skills and Training Score",
				),
				domain(
					"healthScore",
					"Health Deprivation and Disability Score",
				),
				domain("crimeScore", "Crime Score"),
				domain(
					"housingScore",
					"Barriers to Housing and Services Score",
				),
				domain("livingEnvironmentScore", "Living Environment Score"),
			],
		});
	}
	return [...records.values()];
};

/** Reads the dataset's source files into payload parts, for the data build. */
export const readImd = async ({ text }: DatasetReader): Promise<DirectPart[]> =>
	Promise.all(
		(Object.keys(EDITIONS) as Edition[]).map(async (key) => ({
			key,
			records: await parseEdition(text, key),
		})),
	);
