import { compileDuckdbPlaceIndex } from "./duckdbPlaceIndex.ts";
import { writeCacheTables } from "../storage/index.ts";
import { atlasBaseDatabasePath } from "@uk-data-atlas/atlas-db";

import {
	readAreaLookup,
	readSqliteAreaInventory as readAreaInventory,
} from "@uk-data-atlas/areas";
import { readSqliteNamedLocationInventory as readNamedLocationInventory } from "@uk-data-atlas/places";
import { placeIndexTables } from "../storage/index.ts";
import { readBuildBoundaryRegistryFile } from "../geographies/buildBoundaryRegistry.ts";

export const buildDuckdbPlaceIndex = async (repositoryRoot: string) => {
	const databasePath = atlasBaseDatabasePath(repositoryRoot);
	const areaInventory = readAreaInventory(repositoryRoot, databasePath);
	const registry = readBuildBoundaryRegistryFile(repositoryRoot);
	const index = await compileDuckdbPlaceIndex(
		readAreaLookup(repositoryRoot, areaInventory, undefined, databasePath),
		readNamedLocationInventory(repositoryRoot, databasePath),
		areaInventory.contentHash,
		registry.registry,
	);
	const tables = placeIndexTables(index);
	// The stage runs beside assembly, so its generation names the base
	// database and the registry it read, not atlas.sqlite.
	const outputPath = writeCacheTables(repositoryRoot, "place-index", tables, {
		canonical: databasePath,
		payloads: { "boundary-releases": registry.text },
	});

	return {
		outputPath,
		places: index.places.length,
		names: index.names.length,
	};
};
