import assert from "node:assert/strict";
import { test } from "vitest";
import { compileAreaSearchIndex, createAreaLookup } from "@uk-data-atlas/areas";
import { compilePlaceIndex } from "@uk-data-atlas/places";
import type { NamedLocationInventory } from "@uk-data-atlas/places";
import { compileDuckdbAreaSearchIndex } from "../../src/places/duckdbAreaSearch";
import { compileDuckdbPlaceIndex } from "../../src/places/duckdbPlaceIndex";

const release = (
	geography: string,
	boundaryRelease: string,
	areas: { code: string; name: string; aliases?: string[] }[],
) => ({
	schemaVersion: 1 as const,
	contentHash: `sha256:${geography}-${boundaryRelease}`,
	geography,
	boundaryRelease,
	codeProperty: "CODE",
	nameProperty: "NAME",
	areas,
});

const lookup = createAreaLookup([
	release("ward", "2023", [
		{ code: "E05000001", name: "York" },
		{ code: "E05000002", name: "City of York", aliases: ["York", "Yörk"] },
	]),
	release("localAuthority", "2023", [
		{ code: "E06000001", name: "City of York", aliases: ["York", "York"] },
		{ code: "W06000001", name: "Isle of Anglesey", aliases: ["Ynys Môn"] },
	]),
	release("localAuthority", "2021", [
		{ code: "E06000001", name: "York", aliases: ["City of York"] },
	]),
	release("localAuthority", "2027-04-en-planned", [
		{ code: "PLANNED-EAST-SURREY", name: "East Surrey" },
	]),
]);

const locations: NamedLocationInventory = {
	schemaVersion: 1,
	contentHash: "sha256:locations",
	source: {
		artifact: "data/datasets/gazetteer.core.json",
		gazetteerVersion: 1,
	},
	locations: [
		{
			id: "york-region",
			label: "York",
			kind: "editorial-grouping",
			definitionRevision: 1,
			memberGeography: "localAuthority",
			memberCodes: ["E06000001"],
			validity: { from: null, to: null },
			bbox: [-2, 53, -1, 54],
		},
	],
};

for (const [name, areas] of [
	["populated", lookup],
	["empty", createAreaLookup([])],
] as const) {
	test(`area search compilers produce identical ${name} artifacts`, async () => {
		assert.deepEqual(
			await compileDuckdbAreaSearchIndex(areas, "sha256:areas"),
			compileAreaSearchIndex(areas, "sha256:areas"),
		);
	});

	test(`place index compilers produce identical ${name} artifacts`, async () => {
		const namedLocations = name === "populated" ? locations : undefined;
		assert.deepEqual(
			await compileDuckdbPlaceIndex(
				areas,
				namedLocations,
				"sha256:areas",
			),
			compilePlaceIndex(areas, namedLocations, "sha256:areas"),
		);
	});
}

test("neither index finds the areas of a planned release", async () => {
	const areaSearch = compileAreaSearchIndex(lookup, "sha256:areas");
	assert.deepEqual(
		areaSearch.releases.map(({ boundaryRelease }) => boundaryRelease),
		["2021", "2023", "2023"],
	);
	assert.ok(!areaSearch.terms.some((term) => term.includes("surrey")));
	const places = compilePlaceIndex(lookup, undefined, "sha256:areas");
	assert.ok(!places.releases.includes("2027-04-en-planned"));
	assert.ok(!places.places.some(({ code }) => code.startsWith("PLANNED-")));
	assert.ok(!places.names.some((name) => name.includes("surrey")));
});
