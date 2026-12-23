import { LazyAreaLookup } from "./lazyAreaLookup.ts";
import type { AreaInventory, AreaLookup } from "./areaInventory.ts";
import {
	readSqliteAreaCodes,
	readSqliteAreaInventory,
	readSqliteAreas,
	sqliteAreaRecordsOf,
} from "./atlasAreaReader.ts";

/**
 * Area records kept parsed at once, about 125 bytes each. Every release
 * compiled today, about 574,000 records, fits. Some routes read every
 * release of a geography in one request, so a budget smaller than a
 * geography's releases would re-read files on each such request.
 */
export const DEFAULT_AREA_CACHE_RECORDS = 1_000_000;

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
