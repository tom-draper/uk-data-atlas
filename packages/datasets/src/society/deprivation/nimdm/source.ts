import { pick, pickBySubstring } from "../../../helpers/pick.ts";
import { parseCsv } from "../../../helpers/parseCsv.ts";
import { parseNullableInt } from "../../../helpers/parseNumber.ts";
import { sourceDir } from "../../../declaration/sources.ts";
import type {
	DirectRecord,
	DirectPart,
} from "../../../declaration/statistics.ts";
import type { DatasetReader } from "../../../data/catalog/types.ts";
export const LGD_CODES: Record<string, string> = {
	"Antrim and Newtownabbey": "N09000001",
	"Armagh City, Banbridge and Craigavon": "N09000002",
	Belfast: "N09000003",
	"Causeway Coast and Glens": "N09000004",
	"Derry City and Strabane": "N09000005",
	"Fermanagh and Omagh": "N09000006",
	"Lisburn and Castlereagh": "N09000007",
	"Mid and East Antrim": "N09000008",
	"Mid Ulster": "N09000009",
	"Newry, Mourne and Down": "N09000010",
	"Ards and North Down": "N09000011",
};

/** Reads the dataset's source files into payload parts, for the data build. */
export const readNimdm = async ({
	text,
}: DatasetReader): Promise<DirectPart[]> => {
	const { data } = await parseCsv<Record<string, string>>(
		await text(sourceDir("nimdm", "NIMDM17_SOAresults.csv")),
		{ header: true },
	);
	const records = new Map<string, DirectRecord>();
	for (const row of data) {
		const code = pick(row, "SOA2001", "SOA2011", "SOA_Code", "SOA");
		if (!code) continue;
		const parentName = pick(
			row,
			"LGD2014NAME",
			"LGD2014",
			"LGD",
			"Council",
		);
		const parentCode = LGD_CODES[parentName] ?? "";
		const rank = parseNullableInt(
			pickBySubstring(row, "Multiple Deprivation Measure Rank"),
		);
		if (rank === null) continue;
		records.set(code, {
			code,
			name: pick(row, "SOA2001_name", "SOA2011_name", "SOA Name"),
			parents: {
				lgdCode: { code: parentCode, name: parentName },
			},
			values: [{ measure: "nimdm-rank", value: rank }],
		});
	}
	return [{ key: "2017", records: [...records.values()] }];
};
