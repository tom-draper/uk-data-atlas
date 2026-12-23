import { LazyAreaLookup } from "./lazyAreaLookup.ts";
import type { AreaInventory, AreaLookup } from "./areaInventory.ts";
import {
	readSqliteAreaCodes,
	readSqliteAreaInventory,
	readSqliteAreas,
	sqliteAreaRecordsOf,
} from "./atlasAreaReader.ts";

/**
 * Area records kept parsed at once, about 125 bytes each. This holds any one
 * release, and every release of any geography but output areas, whose three
 * hold 546,000 of the million records compiled. A route that reads all of a
 * geography's releases must read each once per request, not once per value.
 */
export const DEFAULT_AREA_CACHE_RECORDS = 250_000;

export const readAreaLookup = (
	repositoryRoot: string,
	inventory?: AreaInventory,
	maxRecords = DEFAULT_AREA_CACHE_RECORDS,
	databasePath?: string,
	cacheReleaseCodes = false,
): AreaLookup => {
	const releases =
		inventory ?? readSqliteAreaInventory(repositoryRoot, databasePath);
	return new LazyAreaLookup(
		(release) => readSqliteAreas(repositoryRoot, release, databasePath),
		releases,
		maxRecords,
		cacheReleaseCodes
			? (release) =>
					readSqliteAreaCodes(repositoryRoot, release, databasePath)
			: undefined,
		sqliteAreaRecordsOf(repositoryRoot, releases, databasePath),
	);
};
