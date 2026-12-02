import assert from "node:assert/strict";
import { test } from "vitest";
import { gzipSync } from "node:zlib";
import { compileTileset } from "@uk-data-atlas/geometry/tiles";
import { readHeader, readMetadata } from "./pmtilesFixtures";

const square = (west: number, south: number, size: number) => ({
	type: "Polygon",
	coordinates: [
		[
			[west, south],
			[west + size, south],
			[west + size, south + size],
			[west, south + size],
			[west, south],
		],
	],
});

const options = {
	name: "ward/test",
	description: "Test wards",
	attribution: "Contains test data",
	names: new Map([["E05000002", "East"]]),
	gzip: gzipSync,
};

test("tiles a coverage and numbers features by code", () => {
	const areas = new Map([
		["E05000002", square(0, 51, 0.1)],
		["E05000001", square(-0.1, 51, 0.1)],
	]);
	const tileset = compileTileset(areas, options);
	const streamed = compileTileset(areas, {
		...options,
		retainTiers: false,
		onTier: (tier, ids) => {
			assert.deepEqual(tier, tileset.compiledTiers.get(tier.tier));
			assert.deepEqual(ids, tileset.ids);
		},
	});
	assert.deepEqual(streamed.archive, tileset.archive);
	assert.deepEqual(streamed.tiers, tileset.tiers);
	assert.equal(streamed.compiledTiers.size, 0);
	assert.deepEqual(
		[...tileset.ids],
		[
			["E05000001", 1],
			["E05000002", 2],
		],
	);
	assert.ok(tileset.tileCount > 0);
	assert.deepEqual(
		tileset.bounds.map((value) => Number(value.toFixed(6))),
		[-0.1, 51, 0.1, 51.1],
	);
	const header = readHeader(tileset.archive);
	assert.equal(header.minZoom, tileset.zooms[0]!.minZoom);
	const metadata = readMetadata(tileset.archive) as Record<string, unknown>;
	assert.equal(metadata.name, "ward/test");
	assert.equal(metadata.attribution, "Contains test data");
});

// Three areas on one edge cannot all be drawn: one would cover another.
test("refuses areas that overlap", () => {
	assert.throws(
		() =>
			compileTileset(
				new Map([
					["E05000001", square(0, 51, 0.1)],
					["E05000002", square(0, 51, 0.1)],
					["E05000003", square(0, 51, 0.1)],
				]),
				options,
			),
		/ward\/test is not a coverage/,
	);
});

// Two squares and a triangle on the border between them: one edge on three areas.
const overlapping = () =>
	new Map([
		["E05000001", square(-0.1, 51, 0.1)],
		["E05000002", square(0, 51, 0.1)],
		[
			"E05000003",
			{
				type: "Polygon",
				coordinates: [
					[
						[0, 51],
						[0.05, 51.05],
						[0, 51.1],
						[0, 51],
					],
				],
			},
		],
	]);

test("tiles a release with exactly the expected number of over-shared edges", () => {
	const areas = overlapping();
	assert.throws(() => compileTileset(areas, options), /is not a coverage/);
	const tileset = compileTileset(areas, { ...options, overlappingEdges: 1 });
	assert.deepEqual([...tileset.ids.keys()].sort(), [...areas.keys()].sort());
	assert.ok(tileset.tileCount > 0);
	assert.throws(
		() => compileTileset(areas, { ...options, overlappingEdges: 2 }),
		/ward\/test has 1 edges on more than two areas, not the 2 expected/,
	);
});

// A border of three edges with a third area on its middle one only, so
// nothing but the over-shared edge marks where an arc has to end.
test("draws an over-shared edge as one arc every area on it shares", async () => {
	const { decomposeArcs, compileTiers } =
		await import("@uk-data-atlas/geometry/tiles");
	const border = [
		[0, 51],
		[0, 51.03],
		[0, 51.06],
		[0, 51.1],
	];
	const areas = new Map([
		[
			"E05000001",
			{
				type: "Polygon",
				coordinates: [
					[[-0.1, 51], ...border, [-0.1, 51.1], [-0.1, 51]],
				],
			},
		],
		[
			"E05000002",
			{
				type: "Polygon",
				coordinates: [
					[
						[0.1, 51],
						[0.1, 51.1],
						...[...border].reverse(),
						[0.1, 51],
					],
				],
			},
		],
		[
			"E05000003",
			{
				type: "Polygon",
				coordinates: [[border[1], border[2], border[1]]],
			},
		],
	]);
	const topology = decomposeArcs(areas);
	assert.equal(topology.overlappingEdges, 1);
	const shared = topology.arcs.findIndex(
		(arc) =>
			arc.length === 2 &&
			arc.some(([x, y]) => x === 0 && y === 51.03) &&
			arc.some(([x, y]) => x === 0 && y === 51.06),
	);
	assert.ok(shared >= 0, "the over-shared edge is not an arc of its own");
	for (const [code, polygons] of topology.areas)
		assert.ok(
			polygons.flat(2).some(({ arc }) => arc === shared),
			`${code} does not use the shared arc`,
		);
	for (const compiled of compileTiers(topology).values())
		for (const [code, geometry] of compiled.areas) {
			const drawn = JSON.stringify(geometry);
			assert.ok(
				drawn.includes("[0,51.03]") && drawn.includes("[0,51.06]"),
				`${code} lost an end of the over-shared edge at ${compiled.tier}`,
			);
		}
});

test("refuses a release with no areas", () => {
	assert.throws(
		() => compileTileset(new Map(), options),
		/No geometry is available for ward\/test/,
	);
});

test("compiled polygon archives retain overlapping areas while strict compilation rejects them", async () => {
	const { compilePolygonArchive } =
		await import("@uk-data-atlas/geometry/tiles");
	const { readTile } = await import("./pmtilesFixtures");
	const { decodeTile } = await import("./vectorTileFixtures");
	const areas = new Map([
		["E05000003", square(0, 51, 0.1)],
		["E05000001", square(0, 51, 0.1)],
		["E05000002", square(0, 51, 0.1)],
	]);
	assert.throws(() => compileTileset(areas, options), /is not a coverage/);
	const result = compilePolygonArchive(areas, options);
	const tile = readTile(result.archive, 0);
	assert.ok(tile);
	const [layer] = decodeTile(tile);
	assert.equal(layer?.name, "boundaries");
	assert.deepEqual(
		layer.features.map(({ id, properties }) => [id, properties.code]),
		[
			[3, "E05000003"],
			[1, "E05000001"],
			[2, "E05000002"],
		],
	);
	assert.ok(layer.features.every((feature) => feature.rings.length === 1));
	assert.deepEqual(areas.get("E05000001"), square(0, 51, 0.1));
});

test("reserves input IDs when a degenerate area disappears from generalised geometry", async () => {
	const { readTile } = await import("./pmtilesFixtures");
	const { decodeTile } = await import("./vectorTileFixtures");
	const result = compileTileset(
		new Map([
			["A", square(0, 51, 0.1)],
			["B", square(0.2, 51, 0)],
			["C", square(0.3, 51, 0.1)],
		]),
		options,
	);
	assert.deepEqual(
		[...result.ids],
		[
			["A", 1],
			["B", 2],
			["C", 3],
		],
	);
	const tile = readTile(result.archive, 0);
	assert.ok(tile);
	assert.deepEqual(
		decodeTile(tile)[0]?.features.map(({ id, properties }) => [
			properties.code,
			id,
		]),
		[
			["A", 1],
			["C", 3],
		],
	);
});
