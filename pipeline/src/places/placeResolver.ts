import { NamedLocationResolver } from "@uk-data-atlas/places";

import { readAreaLookup, readSqliteAreaInventory } from "@uk-data-atlas/areas";
import { AreasResolver } from "@uk-data-atlas/atlas-loader";
import { LineageResolver } from "@uk-data-atlas/relationships";
import { SpatialResolver } from "@uk-data-atlas/areas";
import { type GeographyResolverInputs } from "@uk-data-atlas/atlas-loader";
import { readBuildBoundaryRegistry } from "../geographies/buildBoundaryRegistry.ts";
import {
	readCrosswalkInventory,
	readCrosswalkLookup,
} from "@uk-data-atlas/relationships";
import { createAreaGeometryCache } from "@uk-data-atlas/geometry";
import { readNamedLocationInventory } from "@uk-data-atlas/places";

export const createPlaceResolver = (
	inputs: Pick<
		GeographyResolverInputs,
		| "areaInventory"
		| "areaLookup"
		| "boundaryRegistry"
		| "crosswalkLookup"
		| "areaGeometryCache"
		| "namedLocationInventory"
	>,
) => {
	const areas = new AreasResolver(inputs);
	const locations = new NamedLocationResolver(inputs.namedLocationInventory);
	const spatial = new SpatialResolver(inputs.areaGeometryCache, (id) =>
		areas.area(id),
	);
	const lineage = new LineageResolver(
		inputs.crosswalkLookup,
		(id) => areas.area(id),
		(id) => areas.sameCode(id),
	);
	return {
		area: areas.area.bind(areas),
		areaCodes: areas.areaCodes.bind(areas),
		areaReleases: areas.areaReleases.bind(areas),
		boundaryRelease: areas.boundaryRelease.bind(areas),
		areaGeometry: spatial.areaGeometry.bind(spatial),
		areaNeighbours: spatial.areaNeighbours.bind(spatial),
		areaRelationshipSummary: lineage.areaRelationshipSummary.bind(lineage),
		namedLocations: locations.namedLocations.bind(locations),
		namedLocationsForArea: locations.namedLocationsForArea.bind(locations),
	};
};

export const readPlaceResolver = (
	repositoryRoot: string,
	databasePath: string,
	/**
	 * Parsed crosswalks kept, in estimated bytes. A profile reads the crosswalks
	 * of every release an area appeared in, so a cache that cannot hold them all
	 * parses the same ones again for the next area.
	 */
	crosswalkCacheBytes?: number,
) => {
	const areaInventory = readSqliteAreaInventory(repositoryRoot, databasePath);
	const crosswalkInventory = readCrosswalkInventory(
		repositoryRoot,
		databasePath,
	);
	const crosswalkLookup = readCrosswalkLookup(
		repositoryRoot,
		{
			...crosswalkInventory,
			// Postcode allocations are used for conversions. Place profiles
			// only use lineage, containment and mapped overlaps.
			crosswalks: crosswalkInventory.crosswalks.filter(
				({ method }) => method !== "postcode-area-overlap",
			),
		},
		crosswalkCacheBytes,
		databasePath,
	);
	return createPlaceResolver({
		areaInventory,
		areaLookup: readAreaLookup(
			repositoryRoot,
			areaInventory,
			undefined,
			databasePath,
		),
		// Without `edges`, which reads one area at a time and suits a server
		// answering for one. Profiles ask about every area of every release,
		// so they read each crosswalk whole.
		crosswalkLookup: {
			get: (id) => crosswalkLookup.get(id),
			values: () => crosswalkLookup.values(),
			where: (predicate) => crosswalkLookup.where!(predicate),
		},
		areaGeometryCache: createAreaGeometryCache(repositoryRoot),
		namedLocationInventory: readNamedLocationInventory(
			repositoryRoot,
			databasePath,
		),
		boundaryRegistry: readBuildBoundaryRegistry(repositoryRoot),
	});
};
