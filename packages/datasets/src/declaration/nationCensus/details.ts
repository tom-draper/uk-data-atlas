import { STANDALONE_NATION_CENSUS } from "../nationCensus.ts";
import { NORTHERN_IRELAND_CENSUS_DETAILS } from "./northernIrelandDetails.ts";
import { SCOTLAND_CENSUS_DETAILS } from "./scotlandDetails.ts";
import type { StandaloneNationCensus } from "./shared.ts";

const DETAILS = {
	...SCOTLAND_CENSUS_DETAILS,
	...NORTHERN_IRELAND_CENSUS_DETAILS,
};

/** Every census table with its notes and full category list, for building. */
export const STANDALONE_NATION_CENSUS_DETAILED: readonly StandaloneNationCensus[] =
	STANDALONE_NATION_CENSUS.map(({ total, ...table }) => {
		const detail = DETAILS[table.dataset];
		if (!detail) throw new Error(`No census details for ${table.dataset}`);
		return {
			...table,
			notes: detail.notes,
			categories: [total, ...detail.categories],
		};
	});
