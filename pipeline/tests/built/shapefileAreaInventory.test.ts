import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { readAreaAdapters } from "@uk-data-atlas/areas";
import { compileAreas } from "../../src/geographies/areaInventory";
import { createBoundaryRegistry } from "../../src/geographies/buildBoundaryRegistry";

const repositoryRoot = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../..",
);

test("compiles identities from original Shapefile attribute tables", () => {
	const fullRegistry = createBoundaryRegistry(repositoryRoot);
	const registry = {
		...fullRegistry,
		releases: fullRegistry.releases.filter(
			(release) =>
				(release.geography === "dataZone" &&
					["2001-sc-bfc", "2011-12-sc-bfc"].includes(release.id)) ||
				(release.geography === "superOutputArea" &&
					release.id === "2011-ni"),
		),
	};
	const { artifacts } = compileAreas(
		repositoryRoot,
		registry,
		readAreaAdapters(
			resolve(
				repositoryRoot,
				"services/api/config/area-property-adapters.json",
			),
		),
	);
	const dataZones = artifacts.find(
		(artifact) =>
			artifact.geography === "dataZone" &&
			artifact.boundaryRelease === "2011-12-sc-bfc",
	);
	assert.equal(dataZones?.areas.length, 6976);
	assert.ok(dataZones?.areas.some((area) => area.code === "S01006506"));

	const dataZones2001 = artifacts.find(
		(artifact) =>
			artifact.geography === "dataZone" &&
			artifact.boundaryRelease === "2001-sc-bfc",
	);
	assert.equal(dataZones2001?.areas.length, 6505);
	const byCode = new Map(
		dataZones2001?.areas.map((area) => [area.code, area.name]),
	);
	// Only some councils named their 2001 data zones; the rest go by code.
	assert.equal(byCode.get("S01002340"), "North Barra");
	assert.equal(byCode.get("S01000001"), "S01000001");
	assert.equal(
		[...byCode].filter(([code, name]) => code !== name).length,
		1843,
	);

	const superOutputAreas = artifacts.find(
		(artifact) =>
			artifact.geography === "superOutputArea" &&
			artifact.boundaryRelease === "2011-ni",
	);
	assert.equal(superOutputAreas?.areas.length, 890);
	assert.ok(superOutputAreas?.areas.some((area) => area.code === "95AA01S1"));
});
