import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, test } from "vitest";
import {
	createGeographyResolver,
	createGeographyServices,
} from "@uk-data-atlas/atlas-loader";
import { createAreaLookup } from "@uk-data-atlas/areas";
import type { BoundaryRegistry } from "@uk-data-atlas/catalogue";
import { toWgs84Point } from "@uk-data-atlas/geography";
import { AreaGeometryCache } from "@uk-data-atlas/geometry";
import {
	identityDimensions,
	measureSeriesKey,
	measureSeriesKeySourceKey,
	registerSeriesObservations,
} from "@uk-data-atlas/measures";
import type {
	DataCatalog,
	MeasureObservationArtifact,
	MeasureSource,
} from "@uk-data-atlas/catalogue/node";
import { route } from "./boundRoute";
import {
	areaLookup,
	combineObservations,
	dataCatalog,
	measureObservations,
	registry,
	testContext,
} from "./routeFixtures";
import { postcodeIndexFor, postcodeRow } from "./postcodeFixtures";

const context = testContext({
	boundaryRegistry: registry,
	areaLookup,
	dataCatalog,
	measureDimensions: identityDimensions(dataCatalog),
	measureObservations: combineObservations(dataCatalog, measureObservations),
});

const profile = (query: string, body: unknown) =>
	route("POST", `/v1/areas:profile?${query}`, context, {
		contentType: "application/json",
		text: JSON.stringify(body),
	});

type Result = {
	measure: string;
	status: string;
	value?: number;
	operation?: string;
	inputRecordCount?: number;
	code?: string;
	codesWithoutValue?: string[];
};
type Profile = {
	area: { codes: string[]; duplicatesRemoved?: number };
	summary: { measures: number; answered: number; refused: number };
	results: Result[];
};
const dataOf = (response: { body: unknown }) =>
	(response.body as { data: Profile }).data;

test("sums a count over the codes and refuses what cannot be combined", () => {
	const response = profile("geography=ward&codeYear=2023&period=2022", {
		codes: ["E05000001", "W05000001", "E05000001"],
		measures: ["population", "house-price-median"],
	});
	assert.equal(response.status, 200);
	const data = dataOf(response);
	assert.deepEqual(data.area.codes, ["E05000001", "W05000001"]);
	assert.equal(data.area.duplicatesRemoved, 1);
	assert.deepEqual(data.summary, { measures: 2, answered: 1, refused: 1 });

	const [population, median] = data.results;
	assert.equal(population?.status, "answered");
	assert.equal(population?.value, 300);
	assert.equal(population?.operation, "sum");
	assert.equal(population?.inputRecordCount, 2);

	assert.equal(median?.status, "refused");
	assert.equal(median?.code, "aggregation_not_supported");
});

test("refuses a measure that lacks a value for any code", () => {
	const response = profile("geography=ward&codeYear=2023&period=2022", {
		codes: ["E05000001", "E05000999"],
		measures: ["population"],
	});
	assert.equal(response.status, 200);
	const [result] = dataOf(response).results;
	assert.equal(result?.status, "refused");
	assert.equal(result?.code, "partial_coverage");
	assert.deepEqual(result?.codesWithoutValue, ["E05000999"]);
});

test("names an unknown measure without failing the others", () => {
	const response = profile("geography=ward&codeYear=2023&period=2022", {
		codes: ["E05000001"],
		measures: ["no-such-measure", "population"],
	});
	assert.equal(response.status, 200);
	const [unknown, population] = dataOf(response).results;
	assert.equal(unknown?.status, "refused");
	assert.equal(unknown?.code, "not_found");
	assert.equal(population?.status, "answered");
	assert.equal(population?.value, 100);
});

type Comparison = {
	status: string;
	place?: string;
	value?: number;
	period?: string;
	via?: string;
	difference?: number;
	ratio?: number | null;
	code?: string;
};

test("sets each measure against the same measure for a benchmark place", () => {
	const response = profile("geography=ward&codeYear=2023&period=2022", {
		codes: ["E05000001", "W05000001"],
		measures: ["population", "house-price-median"],
		compareTo: "E05000001",
	});
	assert.equal(response.status, 200);
	const data = dataOf(response) as Profile & { compareTo?: string };
	assert.equal(data.compareTo, "E05000001");
	const [population, median] = data.results as Array<
		Result & { comparison?: Comparison }
	>;
	assert.equal(population?.value, 300);
	const comparison = population?.comparison;
	assert.equal(comparison?.status, "answered");
	assert.equal(comparison?.place, "ward/E05000001");
	assert.equal(comparison?.value, 100);
	assert.equal(comparison?.period, "2022");
	assert.equal(comparison?.difference, 200);
	assert.equal(comparison?.ratio, 3);
	assert.ok(comparison?.via?.startsWith("/v1/data/population"));
	// A refused measure has nothing to compare.
	assert.equal(median?.comparison, undefined);
});

test("refuses a benchmark it cannot read without failing the measure", () => {
	const response = profile("geography=ward&codeYear=2023&period=2022", {
		codes: ["E05000001"],
		measures: ["population"],
		compareTo: "Nowhere At All",
	});
	assert.equal(response.status, 200);
	const [population] = dataOf(response).results as Array<
		Result & { comparison?: Comparison }
	>;
	assert.equal(population?.status, "answered");
	assert.equal(population?.comparison?.status, "refused");
	assert.equal(population?.comparison?.code, "unknown_place");
});

test("reads compareTo as one place", () => {
	for (const compareTo of [42, "", " "])
		assert.equal(
			profile("geography=ward&codeYear=2023", {
				codes: ["E05000001"],
				measures: ["population"],
				compareTo,
			}).status,
			400,
		);
});

test("checks the request before profiling anything", () => {
	assert.equal(
		profile("codeYear=2023", {
			codes: ["E05000001"],
			measures: ["population"],
		}).status,
		400,
	);
	assert.equal(
		profile("geography=ward&codeYear=23", {
			codes: ["E05000001"],
			measures: ["population"],
		}).status,
		400,
	);
	assert.equal(
		profile("geography=ward&codeYear=2023", {
			codes: [],
			measures: ["population"],
		}).status,
		400,
	);
	assert.equal(
		profile("geography=ward&codeYear=2023", {
			codes: ["E05000001"],
			measures: Array.from({ length: 26 }, (_, index) => `m${index}`),
		}).status,
		400,
	);
	assert.equal(
		route(
			"POST",
			"/v1/areas:profile?geography=ward&codeYear=2023",
			context,
			{
				contentType: "text/plain",
				text: "E05000001",
			},
		).status,
		415,
	);
	assert.equal(
		route("GET", "/v1/areas:profile?geography=ward&codeYear=2023", context)
			.status,
		405,
	);
});

test("rebuilds a rate as a mean weighted by its published weight", () => {
	const shareId = "fixture-party-vote-share";
	const weightId = "fixture-valid-votes";
	const source: MeasureSource = {
		datasetId: "population",
		periods: ["2024"],
		sourceGeography: { type: "ward", boundaryYear: 2023 },
		coverage: {
			kind: "partial",
			countries: ["GB-ENG"],
			recordCount: 2,
			note: "Fixture observations.",
		},
	};
	const availability = {
		sourceExact: true as const,
		conversion: false as const,
		aggregation: true,
	};
	const catalog: DataCatalog = {
		...dataCatalog,
		measures: [
			...dataCatalog.measures,
			{
				id: weightId,
				series: { measure: weightId },
				label: "Fixture valid votes",
				valueKind: "count",
				unit: "votes",
				aggregation: {
					kind: "extensive",
					operation: "sum",
					available: true,
				},
				sources: [source],
				availability,
				links: { data: `/v1/data/${weightId}` },
			},
			{
				id: shareId,
				series: { measure: shareId },
				weightSeries: { measure: weightId },
				label: "Fixture party vote share",
				valueKind: "ratio",
				unit: "percent",
				aggregation: {
					kind: "intensive",
					operation: "weighted-mean",
					weight: {
						description: "Valid ballot papers.",
						datasetField: "validVotes",
						measureId: weightId,
					},
					available: true,
				},
				sources: [source],
				availability,
				links: { data: `/v1/data/${shareId}` },
			},
		],
	};
	const artifact = (
		measureId: string,
		values: number[],
	): MeasureObservationArtifact => ({
		schemaVersion: 1,
		contentHash: `sha256:${measureId}`,
		measureId,
		sourceGeography: source.sourceGeography,
		periods: [
			{
				period: "2024",
				records: values.map((value, index) => ({
					areaCode: `E0500000${index + 1}`,
					value,
					status: "observed" as const,
				})),
			},
		],
	});
	const share = artifact(shareId, [25, 80]);
	const weight = artifact(weightId, [100, 400]);
	const observations = [...measureObservations, share, weight];
	registerSeriesObservations(
		observations,
		new Map([
			[
				measureSeriesKeySourceKey(
					measureSeriesKey({ measure: shareId }),
					source,
				),
				share,
			],
			[
				measureSeriesKeySourceKey(
					measureSeriesKey({ measure: weightId }),
					source,
				),
				weight,
			],
		]),
	);
	const response = route(
		"POST",
		"/v1/areas:profile?geography=ward&codeYear=2023&period=2024",
		testContext({
			boundaryRegistry: registry,
			areaLookup,
			dataCatalog: catalog,
			measureDimensions: identityDimensions(catalog),
			measureObservations: observations,
		}),
		{
			contentType: "application/json",
			text: JSON.stringify({
				codes: ["E05000001", "E05000002"],
				measures: [shareId],
				compareTo: "E05000001",
			}),
		},
	);
	assert.equal(response.status, 200);
	const [result] = dataOf(response).results;
	assert.equal(result?.status, "answered");
	// (25 x 100 + 80 x 400) / 500
	assert.equal(result?.value, 69);
	assert.equal(result?.operation, "weighted-mean");
	assert.equal((result as { weight?: { total: number } }).weight?.total, 500);
	// The mean set against the one ward's own share, in percentage points.
	assert.deepEqual(
		(result as { comparison?: Record<string, unknown> }).comparison,
		{
			status: "answered",
			place: "ward/E05000001",
			name: (result as { comparison?: { name: string } }).comparison
				?.name,
			value: 25,
			period: "2024",
			method: "source-exact",
			via: (result as { comparison?: { via: string } }).comparison?.via,
			difference: 44,
			ratio: 69 / 25,
		},
	);
});

// Two wards a kilometre or so across, west and east of a point in London, so
// postcodes with real grid references fall in one or the other.
const [lng, lat] = toWgs84Point([530000, 180000], "EPSG:27700").position;
const D = 0.02;
const square = (x0: number, x1: number) => ({
	type: "Polygon",
	coordinates: [
		[
			[lng + x0 * D, lat - D],
			[lng + x1 * D, lat - D],
			[lng + x1 * D, lat + D],
			[lng + x0 * D, lat + D],
			[lng + x0 * D, lat - D],
		],
	],
});
const wardRelease = "2023-05-gb-ward";
const wards = [
	{ code: "E05000001", geometry: square(-1, 0) },
	{ code: "W05000001", geometry: square(0, 1) },
];
const root = mkdtempSync(join(tmpdir(), "uk-data-atlas-profile-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const input = `boundaries/ward/${wardRelease}/areas.geojson`;
mkdirSync(join(root, "data/source", `boundaries/ward/${wardRelease}`), {
	recursive: true,
});
writeFileSync(
	join(root, "data/source", input),
	JSON.stringify({
		type: "FeatureCollection",
		features: wards.map(({ code, geometry }) => ({
			properties: { CODE: code },
			geometry,
		})),
	}),
);
const postcodeRegistry: BoundaryRegistry = {
	...registry,
	releases: [
		...registry.releases,
		{ ...registry.releases[0]!, id: wardRelease, temporalCoverage: "2023" },
	],
};
const { index: postcodeIndex } = postcodeIndexFor([
	postcodeRow("SW1A 1AA", { east1m: "529700" }),
	postcodeRow("SW1A 1AB", { east1m: "530300" }),
	// Ten kilometres east, beyond both wards.
	postcodeRow("SW1A 1AD", { east1m: "540000" }),
]);
const wardLookup = createAreaLookup([
	{
		schemaVersion: 1,
		contentHash: "sha256:profile-wards",
		geography: "ward",
		boundaryRelease: wardRelease,
		codeProperty: "CODE",
		nameProperty: "NAME",
		areas: wards.map(({ code }) => ({ code, name: code })),
	},
]);
const areaGeometryCache = new AreaGeometryCache(
	root,
	new Map([
		[
			`ward/${wardRelease}`,
			{ input, crs: "EPSG:4326", codeProperty: "CODE" },
		],
	]),
	6,
);
const postcodeContext = testContext({
	boundaryRegistry: postcodeRegistry,
	dataCatalog,
	measureDimensions: identityDimensions(dataCatalog),
	measureObservations: combineObservations(dataCatalog, measureObservations),
	postcodes: createGeographyServices({ postcodeIndex }).postcodes,
	geographyResolver: createGeographyResolver({
		boundaryRegistry: postcodeRegistry,
		areaLookup: wardLookup,
		areaGeometryCache,
		postcodeIndex,
	}),
});
const profilePostcodes = (query: string, body: unknown) =>
	route("POST", `/v1/areas:profile?${query}`, postcodeContext, {
		contentType: "application/json",
		text: JSON.stringify(body),
	});

test("places postcodes in the wards of the code year and profiles them with the codes", () => {
	const response = profilePostcodes(
		"geography=ward&codeYear=2023&period=2022",
		{
			codes: ["E05000001"],
			postcodes: ["sw1a 1aa", "SW1A1AB"],
			measures: ["population"],
		},
	);
	assert.equal(response.status, 200);
	const data = (response.body as { data: any }).data;
	assert.deepEqual(data.area.codes, ["E05000001", "W05000001"]);
	assert.equal(data.area.duplicatesRemoved, 1);
	assert.equal(data.area.boundaryRelease, wardRelease);
	assert.deepEqual(
		data.area.postcodes.map((entry: any) => [
			entry.input,
			entry.postcode,
			entry.code,
		]),
		[
			["sw1a 1aa", "SW1A 1AA", "E05000001"],
			["SW1A1AB", "SW1A 1AB", "W05000001"],
		],
	);
	assert.equal(data.results[0].value, 300);
	assert.ok(data.postcodeSource.attribution.length > 0);
	assert.match(data.postcodeNote, /centroid/);
});

test("refuses the profile when any postcode cannot be placed in one ward", () => {
	const response = profilePostcodes("geography=ward&codeYear=2023", {
		postcodes: ["SW1A 1AA", "SW1A 1AD", "SW1A"],
		measures: ["population"],
	});
	assert.equal(response.status, 422);
	const body = response.body as { rejectedCount: number; rejected: any[] };
	assert.equal(body.rejectedCount, 2);
	assert.deepEqual(
		body.rejected.map((entry) => [entry.input, entry.status]),
		[
			["SW1A 1AD", "no-match"],
			["SW1A", "invalid"],
		],
	);
});

test("refuses postcodes when no release of the code year can place them", () => {
	const early = profilePostcodes("geography=ward&codeYear=2020", {
		postcodes: ["SW1A 1AA"],
		measures: ["population"],
	});
	assert.equal(early.status, 422);
	assert.equal(
		profilePostcodes(
			"geography=ward&codeYear=2023&release=2023-05-gb-ward",
			{
				codes: ["E05000001"],
				measures: ["population"],
			},
		).status,
		400,
	);
});

const rectangle = (x0: number, x1: number, y0: number, y1: number) => ({
	type: "Polygon",
	coordinates: [
		[
			[lng + x0 * D, lat + y0 * D],
			[lng + x1 * D, lat + y0 * D],
			[lng + x1 * D, lat + y1 * D],
			[lng + x0 * D, lat + y1 * D],
			[lng + x0 * D, lat + y0 * D],
		],
	],
});

test("profiles the wards whose label points a drawn polygon contains", () => {
	// Reaches into the east ward, but not as far as its label point.
	const response = profilePostcodes(
		"geography=ward&codeYear=2023&period=2022",
		{
			polygon: rectangle(-0.8, 0.2, -0.5, 0.5),
			measures: ["population"],
		},
	);
	assert.equal(response.status, 200);
	const data = (response.body as { data: any }).data;
	assert.deepEqual(data.area.codes, ["E05000001"]);
	assert.equal(data.area.boundaryRelease, wardRelease);
	assert.equal(data.area.shape.type, "polygon");
	assert.equal(data.area.shape.candidates, 2);
	assert.equal(data.area.shape.included, 1);
	assert.match(data.area.shape.rule, /label point/);
	assert.ok(data.area.shape.selectedAreaKm2 > data.area.shape.shapeAreaKm2);
	assert.equal(data.results[0].status, "answered");
});

test("profiles the wards whose label points lie within a circle", () => {
	// A kilometre round the east ward's middle meets the west ward too, but
	// its label point lies about 1.4 km away.
	const response = profilePostcodes(
		"geography=ward&codeYear=2023&period=2022&release=2023-05-gb-ward",
		{
			circle: { center: [lng + 0.5 * D, lat], radiusM: 1000 },
			measures: ["population"],
		},
	);
	assert.equal(response.status, 200);
	const data = (response.body as { data: any }).data;
	assert.deepEqual(data.area.codes, ["W05000001"]);
	assert.equal(data.area.shape.type, "circle");
	assert.equal(data.area.shape.candidates, 2);
	assert.equal(data.area.shape.shapeAreaKm2, 3.142);
});

test("refuses a shape that cannot be read or selects nothing", () => {
	const statusOf = (body: unknown) =>
		profilePostcodes("geography=ward&codeYear=2023", {
			measures: ["population"],
			...(body as object),
		}).status;
	assert.equal(
		statusOf({ polygon: rectangle(-1, 1, -1, 1), codes: ["E05000001"] }),
		400,
	);
	assert.equal(
		statusOf({
			polygon: rectangle(-1, 1, -1, 1),
			circle: { center: [lng, lat], radiusM: 100 },
		}),
		400,
	);
	const open = rectangle(-1, 1, -1, 1);
	open.coordinates[0]!.pop();
	open.coordinates[0]!.push([lng, lat]);
	assert.equal(statusOf({ polygon: open }), 400);
	assert.equal(
		statusOf({ polygon: { type: "Point", coordinates: [0, 0] } }),
		400,
	);
	assert.equal(
		statusOf({ circle: { center: [lng, lat], radiusM: 50_000 } }),
		400,
	);
	assert.equal(
		statusOf({ circle: { center: [lng, 95], radiusM: 100 } }),
		400,
	);
	// Between the two label points, too small to reach either.
	const empty = profilePostcodes("geography=ward&codeYear=2023", {
		circle: { center: [lng, lat], radiusM: 100 },
		measures: ["population"],
	});
	assert.equal(empty.status, 422);
	assert.equal((empty.body as { areaCount: number }).areaCount, 2);
});
