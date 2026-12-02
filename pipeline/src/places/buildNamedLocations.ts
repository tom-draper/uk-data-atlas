import { packNamedLocations } from "../storage/index.ts";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	geometryBounds,
	newestBoundaryRelease,
} from "@uk-data-atlas/geography";
import {
	countyMemberships,
	SCOTTISH_LIEUTENANCY_AREAS,
	withCeremonialCounties,
	withHistoricCounties,
	type CountyShape,
} from "@uk-data-atlas/places";
import { compileNamedLocations, membersAt } from "@uk-data-atlas/places";
import { releaseMonth } from "@uk-data-atlas/catalogue";
import { isPlannedRelease, toWgs84Geometry } from "@uk-data-atlas/geography";
import { readShapefileFeatures } from "@uk-data-atlas/geometry/shapefile";
import { sourceDir, type SourceName } from "@uk-data-atlas/datasets";
import { createAreaGeometryCache } from "@uk-data-atlas/geometry";
import type { AreaInventory, AreaReleaseArtifact } from "@uk-data-atlas/areas";
import { createAreaLookup } from "@uk-data-atlas/areas";
import { readPublicManifest } from "@uk-data-atlas/atlas-db";
import { compileNamedLocationGeometry } from "@uk-data-atlas/places";
import { sha256 } from "@uk-data-atlas/artifacts";
import { artifactDirectory } from "@uk-data-atlas/atlas-db";
import { readJsonSync } from "../lib/json.ts";

/**
 * Ordnance Survey's ceremonial counties of England and Wales, in WGS84. The
 * file's Scottish lieutenancy areas are left out: see ceremonialCounties.ts.
 */
const readCountyShapes = (
	repositoryRoot: string,
	source: SourceName,
	file: string,
	excludeScottishLieutenancy = false,
): CountyShape[] =>
	readShapefileFeatures(
		join(repositoryRoot, "data/source", sourceDir(source, "source", file)),
	)
		.filter(
			({ properties }) =>
				!excludeScottishLieutenancy ||
				!SCOTTISH_LIEUTENANCY_AREAS.has(properties.NAME!),
		)
		.map(({ properties, geometry }) => {
			const wgs84 = toWgs84Geometry(geometry, "EPSG:27700");
			return {
				name: properties.NAME!,
				geometry: wgs84,
				bounds: geometryBounds(wgs84)!,
			};
		});

const readCeremonialCounties = (repositoryRoot: string) =>
	readCountyShapes(
		repositoryRoot,
		"ceremonial-counties",
		"Boundary-line-ceremonial-counties_region.shp",
		true,
	);

const readHistoricCounties = (repositoryRoot: string) =>
	readCountyShapes(
		repositoryRoot,
		"historic-counties",
		"Boundary-line-historic-counties_region.shp",
	);

export const buildNamedLocations = (repositoryRoot: string) => {
	const source = join(
		artifactDirectory(repositoryRoot),
		"source-data",
		"gazetteer.core.json",
	);
	if (!existsSync(source)) {
		throw new Error(
			`Build the gazetteer core before named locations: ${source}`,
		);
	}
	const outputPath = join(
		artifactDirectory(repositoryRoot),
		"named-locations.json",
	);
	const parsed = compileNamedLocations(source);
	const areaInventory = readPublicManifest<AreaInventory>(
		repositoryRoot,
		"area-inventory.json",
		"releases",
		"area inventory",
	);
	const memberGeographies = new Set([
		"localAuthority",
		...parsed.locations.map((location) => location.memberGeography),
	]);
	const areas = createAreaLookup(
		areaInventory.releases.flatMap((release) =>
			release.status === "available" &&
			memberGeographies.has(release.geography)
				? [
						readJsonSync(
							join(
								artifactDirectory(repositoryRoot),
								release.artifact,
							),
						) as AreaReleaseArtifact,
					]
				: [],
		),
	);
	const cache = createAreaGeometryCache(repositoryRoot, 1);
	const counties = readCeremonialCounties(repositoryRoot);
	const authorityReleases = areaInventory.releases
		.filter(
			(release) =>
				release.status === "available" &&
				release.geography === "localAuthority" &&
				releaseMonth(release.id) !== undefined &&
				// A planned release has no geometry, and the districts it
				// merges stay in office until it takes effect.
				!isPlannedRelease(release.geography, release.id),
		)
		.map((release) => ({
			month: releaseMonth(release.id)!,
			codes: cache.codes("localAuthority", release.id),
			// Read as each authority is placed, so no release's geometry is
			// held beyond its turn.
			geometry: (code: string) =>
				cache.get("localAuthority", release.id, code),
		}));
	const historicCounties = readHistoricCounties(repositoryRoot);
	const withCounties = withHistoricCounties(
		withCeremonialCounties(
			parsed.locations,
			countyMemberships(authorityReleases, counties),
			counties,
		),
		countyMemberships(authorityReleases, historicCounties),
		historicCounties,
	);
	const locations = withCounties.map((location) => {
		// The members current at the latest release, so a location whose
		// members were reorganised is drawn as it is now.
		const current = membersAt(location, "9999-12-31");
		const release = newestBoundaryRelease(
			areaInventory.releases.filter(
				(candidate) =>
					candidate.status === "available" &&
					candidate.geography === location.memberGeography &&
					areas
						.get(`${candidate.geography}/${candidate.id}`)
						?.has(current[0] ?? "") &&
					current.every((code) =>
						areas
							.get(`${candidate.geography}/${candidate.id}`)
							?.has(code),
					),
			),
			{ includeDeprecated: true },
		);
		if (!release) return location;
		try {
			const geometry = compileNamedLocationGeometry(
				cache,
				location.memberGeography,
				release.id,
				current,
			);
			return geometry
				? { ...location, bbox: geometry.bbox, geometry }
				: location;
		} catch {
			return location;
		}
	});
	const content = JSON.stringify({
		schemaVersion: 1,
		source: parsed.source,
		locations,
	});
	const inventory = {
		...parsed,
		contentHash: sha256(content),
		locations,
	};
	writeFileSync(outputPath, `${JSON.stringify(inventory, null, "\t")}\n`);
	packNamedLocations(dirname(outputPath), inventory);
	return { outputPath, count: inventory.locations.length };
};
