export * from "./nationCensus/shared.ts";
import type { StandaloneNationCensus } from "./nationCensus/shared.ts";
import { NORTHERN_IRELAND_CENSUS_TABLES } from "./nationCensus/northernIreland.ts";
import { SCOTLAND_CENSUS_TABLES } from "./nationCensus/scotland.ts";

export const STANDALONE_NATION_CENSUS: readonly StandaloneNationCensus[] = [
	...SCOTLAND_CENSUS_TABLES,
	...NORTHERN_IRELAND_CENSUS_TABLES,
];
