import assert from "node:assert/strict";
import { test } from "vitest";
import type {
	CrosswalkArtifact,
	CrosswalkLookup,
} from "@uk-data-atlas/relationships";
import {
	route,
	registry,
	geographyInventory,
	areaLookup,
	crosswalkArtifact,
	crosswalkInventory,
} from "./routeFixtures";

const merged = {
	...crosswalkArtifact,
	id: "postcode-sector-2024-to-ward-2024",
	method: "postcode-area-overlap",
	quality: "estimated",
	weighting: {
		status: "provided",
		bases: ["postcodes", "population"],
		normalisation: "per-source",
		postcodeVintage: "2024-11",
	},
	from: { geography: "postcodeSector", boundaryRelease: "2024" },
	to: { geography: "ward", boundaryRelease: "2024" },
	records: [
		{
			source: { code: "SW1A 1", labels: ["SW1A 1"], population: 100 },
			targets: [
				{
					code: "E05000001",
					labels: ["Ward one"],
					bases: {
						postcodes: {
							weight: 0.75,
							overlap: 3,
							sourceShare: 0.75,
							targetShare: 0.5,
						},
						population: {
							weight: 1,
							overlap: 100,
							sourceShare: 1,
							targetShare: 0.25,
						},
					},
				},
				{
					code: "E05000002",
					labels: ["Ward two"],
					bases: {
						postcodes: {
							weight: 0.25,
							overlap: 1,
							sourceShare: 0.25,
							targetShare: 1,
						},
					},
				},
			],
		},
		{
			source: { code: "SW1A 2", labels: ["SW1A 2"], population: 0 },
			targets: [
				{
					code: "E05000002",
					labels: ["Ward two"],
					bases: {
						postcodes: {
							weight: 1,
							overlap: 2,
							sourceShare: 1,
							targetShare: 1,
						},
					},
				},
			],
		},
	],
} as unknown as CrosswalkArtifact;

const lookup = new Map([[merged.id, merged]]) satisfies CrosswalkLookup;
const get = (path: string) =>
	route(
		"GET",
		path,
		registry,
		geographyInventory,
		areaLookup,
		crosswalkInventory,
		lookup,
	);
const dataOf = (response: ReturnType<typeof get>) =>
	"data" in response.body ? (response.body.data as any) : undefined;

test("serves a postcode area crosswalk with every basis", () => {
	const detail = get(`/v1/crosswalks/${merged.id}`);
	assert.equal(detail.status, 200);
	assert.deepEqual(dataOf(detail).weighting.bases, [
		"postcodes",
		"population",
	]);

	const records = get(`/v1/crosswalks/${merged.id}/records`);
	assert.equal(records.status, 200);
	assert.deepEqual(dataOf(records), merged.records);
});

test("serves one basis by parameter or by the id it once had", () => {
	for (const path of [
		`/v1/crosswalks/${merged.id}/records?basis=population`,
		`/v1/crosswalks/${merged.id}-by-population/records`,
		`/v1/crosswalks/${merged.id}-by-population/records?basis=population`,
	]) {
		const response = get(path);
		assert.equal(response.status, 200, path);
		assert.deepEqual(dataOf(response), [
			{
				source: {
					code: "SW1A 1",
					labels: ["SW1A 1"],
					coverage: 1,
					population: 100,
				},
				targets: [
					{
						code: "E05000001",
						labels: ["Ward one"],
						weight: 1,
						population: 100,
						sourceShare: 1,
						targetShare: 0.25,
					},
				],
			},
		]);
	}

	const detail = get(`/v1/crosswalks/${merged.id}-by-postcodes`);
	assert.equal(detail.status, 200);
	assert.equal(dataOf(detail).id, `${merged.id}-by-postcodes`);
	assert.equal(dataOf(detail).weighting.basis, "postcodes");
	assert.equal(dataOf(detail).weighting.bases, undefined);

	const filtered = get(
		`/v1/crosswalks/${merged.id}/records?basis=postcodes&source=SW1A%202`,
	);
	assert.equal(filtered.status, 200);
	assert.deepEqual(dataOf(filtered)[0].targets[0], {
		code: "E05000002",
		labels: ["Ward two"],
		weight: 1,
		postcodes: 2,
		sourceShare: 1,
		targetShare: 1,
	});
});

test("refuses a basis the crosswalk or id does not allow", () => {
	for (const path of [
		`/v1/crosswalks/${merged.id}?basis=households`,
		`/v1/crosswalks/${merged.id}-by-postcodes/records?basis=population`,
		"/v1/crosswalks/constituency-2010-to-2024?basis=postcodes",
	])
		assert.equal(
			route(
				"GET",
				path,
				registry,
				geographyInventory,
				areaLookup,
				crosswalkInventory,
				new Map<string, CrosswalkArtifact>([
					...lookup,
					[crosswalkArtifact.id, crosswalkArtifact],
				]),
			).status,
			400,
			path,
		);
	assert.equal(get(`/v1/crosswalks/${merged.id}-by-households`).status, 404);
	assert.equal(get("/v1/crosswalks/unknown-by-postcodes").status, 404);
});
