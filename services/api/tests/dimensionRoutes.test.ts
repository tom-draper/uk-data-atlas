import assert from "node:assert/strict";
import { test } from "vitest";
import Fastify from "fastify";
import { measureExportRoutes } from "../src/data/measureExportRoutes";
import { catalogueFastifyRoutes } from "../src/catalogue/catalogueFastifyRoutes";
import type {
	DataCatalog,
	Measure,
	MeasureObservationArtifact,
} from "@uk-data-atlas/catalogue/node";
import type {
	DimensionalMeasure,
	MeasureDimensions,
	MeasureSeriesIdentity,
} from "@uk-data-atlas/measures";
import { route } from "./boundRoute";
import { handleMeasureExport } from "../src/bulk/bulkRoutes";
import { handleDataRoutes } from "../src/data/dataRoutes";
import { handleDataSeriesRoutes } from "../src/data/dataSeriesRoutes";
import {
	dimensionCatalogue,
	measureSeriesSourceKey,
	registerSeriesObservations,
} from "@uk-data-atlas/measures";
import { resolveDimensionRequest } from "../src/dimensions/dimensionRequests";
import { pathChoiceHref } from "../src/dimensions/seriesSelection";
import { seriesResponse } from "../src/dimensions/dimensionResponses";
import {
	areaLookup,
	containmentCrosswalk,
	crosswalkInventory,
	crosswalkLookup,
	dataCatalog,
	geographyInventory,
	measureCompatibilityInventory,
	populationLocalAuthorityObservations,
	populationObservations,
	testContext,
} from "./routeFixtures";

/**
 * Measures named with dimension filters. The fixture publishes crime as three
 * catalogue ids (`crime-total`, `crime-burglary`, `crime-robbery`) and votes
 * for one party from two datasets, and maps them onto `recorded-crimes` by
 * offence and `party-votes` by party.
 */

const template = dataCatalog.measures[0]!;

const wardMeasure = (
	id: string,
	label: string,
	datasetId: string,
	type: "ward" | "localAuthority" = "ward",
): Measure => ({
	...template,
	id,
	series: undefined,
	label,
	unit: "offences",
	sources: [
		{
			datasetId,
			periods: ["2022"],
			sourceGeography: { type, boundaryYear: 2023 },
			coverage: {
				kind: "partial",
				countries: ["GB-ENG", "GB-WLS"],
				recordCount: 2,
				note: "England and Wales only.",
			},
		},
	],
	links: { data: `/v1/data/${id}` },
});

const observations = (
	measureId: string,
	values: [number, number],
	type: "ward" | "localAuthority" = "ward",
): MeasureObservationArtifact => ({
	schemaVersion: 1,
	contentHash: `sha256:${measureId}`,
	measureId,
	sourceGeography: { type, boundaryYear: 2023 },
	periods: [
		{
			period: "2022",
			records: (type === "ward"
				? ["E05000001", "W05000001"]
				: ["E06000001", "N09000001"]
			).map((areaCode, index) => ({
				areaCode,
				value: values[index]!,
				status: "observed" as const,
			})),
		},
	],
});

const dataset = dataCatalog.datasets[0]!;

const catalog: DataCatalog = {
	...dataCatalog,
	datasets: [
		...dataCatalog.datasets,
		...["crime", "local", "general", "population-uk"]
			.filter(
				(id) => !dataCatalog.datasets.some((held) => held.id === id),
			)
			.map((id) => ({ ...dataset, id })),
	],
	measures: [
		...dataCatalog.measures,
		wardMeasure("crime-total", "Total recorded crime", "crime"),
		{
			...wardMeasure("crime-burglary", "Burglary", "crime"),
			aliases: ["burglary-reports"],
		},
		wardMeasure("crime-robbery", "Robbery", "crime"),
		wardMeasure(
			"local-election-lab-votes",
			"Local votes for Labour",
			"local",
		),
		wardMeasure(
			"general-election-lab-votes",
			"General votes for Labour",
			"general",
			"localAuthority",
		),
	],
};

const measureDimensions: MeasureDimensions = {
	vocabulary: {
		schemaVersion: 1,
		measures: {
			population: {
				label: "Population",
				description: "People.",
				unit: "people",
				valueKind: "count",
				aggregation: "sum",
			},
			"recorded-crimes": {
				label: "Police recorded crime",
				description: "Offences recorded by the police.",
				unit: "offences",
				valueKind: "count",
				aggregation: "sum",
			},
			"party-votes": {
				label: "Party votes",
				description: "Votes cast for a party.",
				unit: "votes",
				valueKind: "count",
				aggregation: "sum",
			},
		},
		dimensions: {
			offence: {
				label: "Offence",
				members: [
					{ code: "total", label: "All recorded crime" },
					{ code: "theft", label: "Theft offences", parent: "total" },
					{ code: "burglary", label: "Burglary", parent: "theft" },
					{ code: "robbery", label: "Robbery", parent: "total" },
				],
			},
			party: {
				label: "Party",
				members: [
					{ code: "lab", label: "Labour" },
					{ code: "con", label: "Conservative" },
				],
			},
		},
	},
	config: {
		measures: {},
		dimensions: {},
		members: {},
		defaults: {},
	},
};

const seriesById: Record<string, MeasureSeriesIdentity> = {
	population: { measure: "population" },
	"crime-total": {
		measure: "recorded-crimes",
		dimensions: { offence: "total" },
	},
	"crime-burglary": {
		measure: "recorded-crimes",
		dimensions: { offence: "burglary" },
	},
	"crime-robbery": {
		measure: "recorded-crimes",
		dimensions: { offence: "robbery" },
	},
	"local-election-lab-votes": {
		measure: "party-votes",
		dimensions: { party: "lab" },
		datasetId: "local",
	},
	"general-election-lab-votes": {
		measure: "party-votes",
		dimensions: { party: "lab" },
		datasetId: "general",
	},
};

catalog.measures = catalog.measures.map((measure) => ({
	...measure,
	series: seriesById[measure.id],
}));

const indexedObservations = (
	entries: Array<[MeasureObservationArtifact, string, string]>,
): MeasureObservationArtifact[] => {
	const artifacts = entries.map(([artifact]) => artifact);
	registerSeriesObservations(
		artifacts,
		new Map(
			entries.map(([artifact, id, datasetId]) => {
				const measure = catalog.measures.find(
					(candidate) => candidate.id === id,
				)!;
				const source = measure.sources.find(
					(candidate) => candidate.datasetId === datasetId,
				)!;
				return [
					measureSeriesSourceKey(measure.series!, source),
					artifact,
				];
			}),
		),
	);
	return artifacts;
};

const context = testContext({
	geographyInventory,
	areaLookup,
	crosswalkInventory,
	crosswalkLookup,
	dataCatalog: catalog,
	measureCompatibilityInventory,
	measureDimensions,
	measureObservations: indexedObservations([
		[populationObservations, "population", "population"],
		[populationLocalAuthorityObservations, "population", "population-uk"],
		[observations("crime-total", [50, 70]), "crime-total", "crime"],
		[observations("crime-burglary", [5, 7]), "crime-burglary", "crime"],
		[observations("crime-robbery", [2, 3]), "crime-robbery", "crime"],
		[
			observations("local-election-lab-votes", [400, 600]),
			"local-election-lab-votes",
			"local",
		],
		[
			observations(
				"general-election-lab-votes",
				[9000, 8000],
				"localAuthority",
			),
			"general-election-lab-votes",
			"general",
		],
	]),
});

const get = (url: string) => route("GET", url, context);
/** The datasets an attribution response credits. */
const resourceIds = (response: ReturnType<typeof get>) =>
	(data(response).resources as Array<{ id: string }>).map(({ id }) => id);
const data = (response: ReturnType<typeof get>) =>
	(response.body as { data: Record<string, unknown> }).data;

test("exports the resolved series using the public measure path", () => {
	const resolved = resolveDimensionRequest(
		"/v1/data/recorded-crimes/export?offence=burglary",
		context,
	);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.equal(resolved.url, "/v1/data/recorded-crimes/export");
	assert.equal(resolved.series.dimensions.offence, "burglary");
	const series = dimensionCatalogue(catalog, measureDimensions)
		.measure("recorded-crimes")!
		.series.find((entry) => entry.dimensions.offence === "burglary")!;
	const file = {
		format: "parquet" as const,
		artifact: "burglary.parquet",
		href: "/",
		bytes: 10,
		contentHash: "sha256:burglary",
	};
	const response = handleMeasureExport({
		context: {
			...context,
			exportManifest: {
				schemaVersion: 1,
				contentHash: "sha256:manifest",
				dataCatalogHash: catalog.contentHash,
				fields: {},
				datasets: {},
				exports: [],
				measureExports: [
					{ measureId: "crime-burglary", formats: [file] },
				],
			},
			exportFiles: new Map([
				[file.artifact, { ...file, path: file.artifact }],
			]),
		},
		releaseId: "release",
		parsedUrl: new URL("http://localhost/v1/data/recorded-crimes/export"),
		segments: ["v1", "data", "recorded-crimes", "export"],
		series,
	});
	assert.equal(response.status, 200);
	assert.equal(
		response.representation?.contentType,
		"application/vnd.apache.parquet",
	);
});

test("data handlers use the selected series with a public measure path", () => {
	const series = dimensionCatalogue(catalog, measureDimensions)
		.measure("recorded-crimes")!
		.series.find((entry) => entry.dimensions.offence === "burglary")!;
	const base = {
		context,
		releaseId: "release",
		series,
		dispatch: () => {
			throw new Error("Unexpected dispatch");
		},
	};
	const table = handleDataRoutes({
		...base,
		parsedUrl: new URL("http://localhost/v1/data/recorded-crimes"),
		segments: ["v1", "data", "recorded-crimes"],
	});
	assert.equal(table?.status, 200);
	const direct = (
		table!.body as {
			data: {
				measure: { id: string; links: { data: string } };
				provenance: { measure: { id: string; href: string } };
			};
		}
	).data;
	assert.equal(direct.measure.id, "recorded-crimes");
	assert.equal(
		direct.measure.links.data,
		"/v1/data/recorded-crimes?offence=burglary",
	);
	assert.deepEqual(direct.provenance.measure, {
		id: "recorded-crimes",
		href: "/v1/measures/recorded-crimes",
	});
	assert.equal(
		(table!.body as { data: { records: Array<{ value: number }> } }).data
			.records[0]?.value,
		5,
	);
	const temporal = handleDataSeriesRoutes({
		...base,
		parsedUrl: new URL(
			"http://localhost/v1/data/recorded-crimes/series?place=ward/E05000001",
		),
		segments: ["v1", "data", "recorded-crimes", "series"],
	});
	assert.equal(temporal?.status, 200);
	const directSeries = (
		temporal!.body as {
			data: {
				measure: { id: string };
				provenance: { measure: { id: string } };
			};
		}
	).data;
	assert.equal(directSeries.measure.id, "recorded-crimes");
	assert.equal(directSeries.provenance.measure.id, "recorded-crimes");
});

test("routes a dimensional time series to the selected members", () => {
	const response = get(
		"/v1/data/recorded-crimes/series?place=ward/E05000001&offence=burglary",
	);
	assert.equal(response.status, 200);
	assert.equal(
		(data(response).series as Array<{ value: number }>)[0]?.value,
		5,
	);
});

test("constructs a place refusal with the public measure before response decoration", () => {
	const url =
		"/v1/data/recorded-crimes/series?place=NotARealPlace&offence=burglary";
	const resolved = resolveDimensionRequest(url, context);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	const response = handleDataSeriesRoutes({
		context,
		releaseId: "2023-05-uk-bgc",
		parsedUrl: new URL(resolved.url, "http://localhost"),
		segments: ["v1", "data", "recorded-crimes", "series"],
		series: resolved.series,
		dispatch: () => {
			throw new Error("Unexpected dispatch");
		},
	});
	assert.equal(response?.status, 404);
	const body = JSON.stringify(response?.body);
	assert.match(body, /recorded-crimes/);
	assert.match(body, /offence=burglary/);
	assert.doesNotMatch(body, /crime-burglary/);
});

test("routes comparisons by public measure and selected members", () => {
	const url =
		"/v1/data/recorded-crimes/compare?period=2022&geography=ward&codeYear=2023&baselinePlace=E05000001&comparisonPlace=W05000001&offence=burglary";
	const resolved = resolveDimensionRequest(url, context);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.match(resolved.url, /^\/v1\/data\/recorded-crimes\/compare\?/);
	assert.equal(resolved.series.dimensions.offence, "burglary");
	const response = get(url);
	assert.equal(response.status, 200);
	assert.doesNotMatch(
		JSON.stringify(response.body),
		/\/v1\/(?:data|measures)\/crime-burglary/,
	);
	assert.equal(
		(data(response).measure as { id: string }).id,
		"recorded-crimes",
	);
	const comparison = data(response).comparison as {
		baseline: { value: number };
		comparison: { value: number };
	};
	assert.equal(comparison.baseline.value, 5);
	assert.equal(comparison.comparison.value, 7);
});

test("pages dimensional conversions without mixing series", () => {
	const crosswalk = {
		...containmentCrosswalk,
		id: "crime-ward-to-authority",
		records: [
			{
				source: { code: "E05000001", labels: [] },
				targets: [{ code: "E08000001", labels: [] }],
			},
			{
				source: { code: "W05000001", labels: [] },
				targets: [{ code: "W06000001", labels: [] }],
			},
		],
	};
	const conversionContext = testContext({
		geographyInventory,
		areaLookup,
		dataCatalog: catalog,
		measureDimensions,
		measureObservations: indexedObservations([
			[observations("crime-burglary", [5, 7]), "crime-burglary", "crime"],
			[observations("crime-robbery", [2, 3]), "crime-robbery", "crime"],
		]),
		crosswalkLookup: new Map([[crosswalk.id, crosswalk]]),
	});
	const base = `/v1/data/recorded-crimes/convert?offence=burglary&period=2022&geography=ward&codeYear=2023&crosswalk=${crosswalk.id}&limit=1`;
	const resolved = resolveDimensionRequest(base, conversionContext);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.match(resolved.url, /^\/v1\/data\/recorded-crimes\/convert\?/);
	const first = route("GET", base, conversionContext);
	assert.equal(first.status, 200, JSON.stringify(first.body));
	assert.doesNotMatch(
		JSON.stringify(first.body),
		/\/v1\/(?:data|measures)\/crime-burglary/,
	);
	assert.equal(
		(data(first).records as Array<{ value: number }>)[0]?.value,
		5,
	);
	const cursor = (first.body as { meta: { nextCursor: string } }).meta
		.nextCursor;
	assert.ok(cursor);
	const next = route("GET", `${base}&cursor=${cursor}`, conversionContext);
	assert.equal(next.status, 200);
	assert.equal((data(next).records as Array<{ value: number }>)[0]?.value, 7);
	const other = route(
		"GET",
		base.replace("burglary", "robbery") + `&cursor=${cursor}`,
		conversionContext,
	);
	assert.equal(other.status, 400);
	assert.equal((other.body as { code?: string }).code, "invalid_cursor");
});

test("pages dimensional change without mixing series", () => {
	const measures = catalog.measures.map((measure) =>
		["crime-burglary", "crime-robbery"].includes(measure.id)
			? {
					...measure,
					sources: measure.sources.map((source) => ({
						...source,
						periods: ["2022", "2023"],
					})),
				}
			: measure,
	);
	const artifacts = [
		observations("crime-burglary", [5, 7]),
		observations("crime-robbery", [2, 3]),
	].map((artifact) => ({
		...artifact,
		periods: [
			...artifact.periods,
			{
				...artifact.periods[0]!,
				period: "2023",
				records: artifact.periods[0]!.records.map((record) => ({
					...record,
					value: record.value! + 1,
				})),
			},
		],
	}));
	const changeContext = testContext({
		...context,
		dataCatalog: { ...catalog, measures },
		measureObservations: indexedObservations([
			[artifacts[0]!, "crime-burglary", "crime"],
			[artifacts[1]!, "crime-robbery", "crime"],
		]),
	});
	const base =
		"/v1/data/recorded-crimes/change?offence=burglary&startPeriod=2022&endPeriod=2023&limit=1";
	const resolved = resolveDimensionRequest(base, changeContext);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.match(resolved.url, /^\/v1\/data\/recorded-crimes\/change\?/);
	const first = route("GET", base, changeContext);
	assert.equal(first.status, 200, JSON.stringify(first.body));
	assert.doesNotMatch(
		JSON.stringify(first.body),
		/\/v1\/(?:data|measures)\/crime-burglary/,
	);
	const cursor = (first.body as { meta: { nextCursor: string } }).meta
		.nextCursor;
	assert.ok(cursor);
	assert.equal(
		route("GET", `${base}&cursor=${cursor}`, changeContext).status,
		200,
	);
	const other = route(
		"GET",
		base.replace("burglary", "robbery") + `&cursor=${cursor}`,
		changeContext,
	);
	assert.equal(other.status, 400);
	assert.equal((other.body as { code?: string }).code, "invalid_cursor");
});

test("pages dimensional rankings without mixing series", () => {
	const base = "/v1/data/recorded-crimes/rankings?offence=burglary&limit=1";
	const resolved = resolveDimensionRequest(base, context);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.match(resolved.url, /^\/v1\/data\/recorded-crimes\/rankings\?/);
	const first = get(base);
	assert.equal(first.status, 200);
	const cursor = (first.body as { meta: { nextCursor: string } }).meta
		.nextCursor;
	assert.ok(cursor);
	assert.equal(get(`${base}&cursor=${cursor}`).status, 200);
	const other = get(
		`/v1/data/recorded-crimes/rankings?offence=robbery&limit=1&cursor=${cursor}`,
	);
	assert.equal(other.status, 400);
	assert.equal((other.body as { code?: string }).code, "invalid_cursor");
});

test("pages dimensional tables without mixing series", () => {
	const base = "/v1/data/recorded-crimes?offence=burglary&limit=1";
	const resolved = resolveDimensionRequest(base, context);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.match(resolved.url, /^\/v1\/data\/recorded-crimes\?/);
	const first = get(base);
	assert.equal(first.status, 200);
	const cursor = (first.body as { meta: { nextCursor: string } }).meta
		.nextCursor;
	assert.ok(cursor);
	const next = get(`${base}&cursor=${cursor}`);
	assert.equal(next.status, 200);
	assert.equal((data(next).records as Array<{ value: number }>)[0]?.value, 7);
	const other = get(
		`/v1/data/recorded-crimes?offence=robbery&limit=1&cursor=${cursor}`,
	);
	assert.equal(other.status, 400);
	assert.equal((other.body as { code?: string }).code, "invalid_cursor");
	const csv = get(`${base}&format=csv`);
	assert.match(String(csv.representation?.body), /"recorded-crimes"/);
	assert.doesNotMatch(String(csv.representation?.body), /crime-burglary/);
	assert.match(String(csv.representation?.body), /offence/);
	const ndjson = get(`${base}&format=ndjson`);
	const row = JSON.parse(
		String(ndjson.representation?.body).trim().split("\n")[0]!,
	);
	assert.equal(row.measureId, "recorded-crimes");
	assert.deepEqual(JSON.parse(row.dimensions), { offence: "burglary" });
	const link = csv.representation?.headers?.link;
	assert.ok(link);
	assert.match(link, /^<\/v1\/data\/recorded-crimes\?/);
	assert.match(link, /offence=burglary/);
	const href = link.match(/^<([^>]+)>/)?.[1];
	assert.ok(href);
	assert.equal(get(href).status, 200);
});

test("reads a measure with a member filter as that series", () => {
	const resolved = resolveDimensionRequest(
		"/v1/data/recorded-crimes/value?place=ward/E05000001&offence=burglary",
		context,
	);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	assert.equal(
		resolved.url,
		"/v1/data/recorded-crimes/value?place=ward%2FE05000001",
	);
	assert.equal(resolved.series.dimensions.offence, "burglary");
	const response = get(
		"/v1/data/recorded-crimes/value?place=ward/E05000001&offence=burglary",
	);
	assert.equal(response.status, 200);
	const body = data(response);
	assert.deepEqual(
		body.answer && (body.answer as { value: number }).value,
		5,
	);
	assert.deepEqual(body.dimensions, {
		offence: { member: "burglary", label: "Burglary" },
	});
	assert.equal((body.measure as { id: string }).id, "recorded-crimes");
	assert.equal(body.resolvedFrom, undefined);
	assert.match(String(body.via), /^\/v1\/data\/recorded-crimes\/series\?/);
	assert.match(String(body.via), /offence=burglary/);
});

test("preserves response content when adding the selected dimensions", () => {
	const resolved = resolveDimensionRequest(
		"/v1/data/recorded-crimes?offence=burglary",
		context,
	);
	assert.equal(resolved.kind, "series");
	if (resolved.kind !== "series") throw new Error("Expected a series");
	const original = get("/v1/data/recorded-crimes?offence=burglary");
	if (!("data" in original.body)) throw new Error("Expected data");
	const note = "The source mentions /v1/data/crime-burglary in its notes.";
	const response = seriesResponse(
		{ ...original, body: { ...original.body, data: { note } } },
		resolved.series,
		resolved.reading,
	);
	assert.equal(data(response).note, note);
});

test("dispatches nested value lookups with the selected public series", () => {
	const paths: string[] = [];
	const response = route(
		"GET",
		"/v1/data/recorded-crimes/value?place=ward/E05000001&offence=burglary",
		{
			...context,
			operationMatcher: (path) => {
				paths.push(path);
				return { route: "unmatched" };
			},
		},
	);
	assert.equal(response.status, 200);
	assert.equal((data(response).answer as { value: number }).value, 5);
	assert.ok(paths.includes("/v1/data/recorded-crimes/series"));
	assert.ok(!paths.includes("/v1/data/crime-burglary/series"));
	const via = String(data(response).via);
	assert.match(via, /offence=burglary/);
	const repeated = get(via);
	assert.equal(repeated.status, 200);
	assert.equal(
		(data(repeated).series as { value: number }[]).at(-1)?.value,
		5,
	);
});

test("takes the dimensions object form of a filter", () => {
	const response = get(
		"/v1/data/recorded-crimes/value?place=ward/E05000001&dimensions%5Boffence%5D=robbery",
	);
	assert.equal(response.status, 200);
	assert.equal((data(response).answer as { value: number }).value, 2);
});

test("uses the selected series for explicit value aggregation", () => {
	const response = get(
		"/v1/data/recorded-crimes/value?place=E92000001&offence=burglary&geography=ward&codeYear=2023",
	);
	assert.equal(response.status, 200);
	assert.equal((data(response).record as { value: number }).value, 5);
	assert.equal(
		(data(response).measure as { id: string }).id,
		"recorded-crimes",
	);
});

test("uses a dimension's total when the request names no member, and says so", () => {
	const response = get("/v1/data/recorded-crimes/value?place=ward/E05000001");
	assert.equal(response.status, 200);
	const body = data(response);
	assert.equal((body.answer as { value: number }).value, 50);
	assert.deepEqual(body.defaults, { offence: "total" });
	assert.deepEqual(body.dimensions, {
		offence: {
			member: "total",
			label: "All recorded crime",
			defaulted: true,
		},
	});
	assert.match(String(body.note), /No offence was given, so its total/);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/data/recorded-crimes/value?place=ward%2FE05000001&offence=total",
	);
});

test("retired path ids return 404 and reviewed aliases still work", () => {
	for (const path of [
		"/v1/data/crime-burglary/value?place=ward/E05000001",
		"/v1/measures/crime-burglary",
		"/v1/map-resources/ward/latest/join/crime-burglary",
	]) {
		const response = get(path);
		assert.equal(response.status, 404);
		assert.deepEqual(response.body, {
			type: "https://api.ukdataatlas.com/problems/not-found",
			title: "Not Found",
			status: 404,
			detail: "No published measure matches that id.",
		});
	}
	const alias = get("/v1/data/burglary-reports/value?place=ward/E05000001");
	assert.equal(alias.status, 200);
	assert.equal((data(alias).answer as { value: number }).value, 5);
	assert.equal(alias.headers?.deprecation, undefined);
	assert.deepEqual(data(alias).resolvedFrom, {
		id: "burglary-reports",
		measure: "recorded-crimes",
		dimensions: { offence: "burglary" },
	});
	assert.equal(get("/v1/measures/burglary-reports").status, 200);
});

test("registered export and catalogue routes reject retired ids", async () => {
	const app = Fastify();
	await app.register(measureExportRoutes, { prefix: "/v1", context });
	await app.register(catalogueFastifyRoutes, { prefix: "/v1", context });
	try {
		for (const url of [
			"/v1/data/crime-burglary/export",
			"/v1/measures/crime-burglary",
			"/v1/measures/Crime%20Burglary",
		]) {
			const response = await app.inject({ method: "GET", url });
			assert.equal(response.statusCode, 404, url);
			assert.equal(response.json().code, undefined);
		}
		assert.equal(
			(
				await app.inject({
					method: "GET",
					url: "/v1/measures/burglary-reports",
				})
			).statusCode,
			200,
		);
	} finally {
		await app.close();
	}
});

test("answers every member at once for *", () => {
	const response = get(
		"/v1/data/recorded-crimes/value?place=ward/E05000001&offence=*",
	);
	assert.equal(response.status, 200);
	const body = data(response) as {
		breakdown: Array<{
			dimensions: Record<string, { member: string }>;
			data: { answer: { value: number } };
		}>;
	};
	assert.deepEqual(
		body.breakdown.map((entry) => [
			entry.dimensions.offence!.member,
			entry.data.answer.value,
		]),
		[
			["total", 50],
			["burglary", 5],
			["robbery", 2],
		],
	);
});

test("refuses a member or dimension the measure does not have", () => {
	const member = get(
		"/v1/data/recorded-crimes/value?place=Abbey&offence=arson",
	);
	assert.equal(member.status, 400);
	assert.equal(
		(member.body as { code?: string }).code,
		"unknown_dimension_member",
	);
	assert.deepEqual((member.body as { members?: string[] }).members, [
		"total",
		"burglary",
		"robbery",
	]);
	const dimension = get(
		"/v1/data/recorded-crimes/value?place=Abbey&party=lab",
	);
	assert.equal(dimension.status, 400);
	assert.equal(
		(dimension.body as { code?: string }).code,
		"unknown_dimension",
	);
});

test("an operation that answers one series refuses a breakdown with choices", () => {
	const response = get("/v1/data/recorded-crimes?offence=*");
	assert.equal(response.status, 409);
	const body = response.body as {
		code?: string;
		choices?: Array<{ href: string }>;
	};
	assert.equal(body.code, "ambiguous_dimension");
	assert.deepEqual(
		body.choices?.map((choice) => choice.href),
		[
			"/v1/data/recorded-crimes?offence=total",
			"/v1/data/recorded-crimes?offence=burglary",
			"/v1/data/recorded-crimes?offence=robbery",
		],
	);
});

test("a series with no match lists choices that drop a dataset they lack", () => {
	const response = get(
		"/v1/data/recorded-crimes?offence=burglary&datasetId=general",
	);
	assert.equal(response.status, 404);
	const body = response.body as {
		code?: string;
		choices?: Array<{ href: string }>;
	};
	assert.equal(body.code, "no_matching_series");
	assert.deepEqual(
		body.choices?.map((choice) => choice.href),
		[
			"/v1/data/recorded-crimes?offence=total",
			"/v1/data/recorded-crimes?offence=burglary",
			"/v1/data/recorded-crimes?offence=robbery",
		],
	);
	const votes = get("/v1/data/party-votes?party=lab&datasetId=crime");
	assert.deepEqual(
		(votes.body as { choices?: Array<{ href: string }> }).choices?.map(
			(choice) => choice.href,
		),
		[
			"/v1/data/party-votes?party=lab&datasetId=local",
			"/v1/data/party-votes?party=lab&datasetId=general",
		],
	);
});

test("a choice drops the filters its series lacks", () => {
	const measure = {
		id: "households",
		dimensions: [{ id: "tenure" }, { id: "cars" }],
	} as unknown as DimensionalMeasure;
	const href = pathChoiceHref(
		measure,
		new URL(
			"http://localhost/v1/data/households?tenure=social&dimensions[cars]=none&period=2021",
		),
		2,
	);
	assert.equal(
		href({ dimensions: { cars: "one" }, datasetId: "d" } as never),
		"/v1/data/households?period=2021&cars=one&datasetId=d",
	);
});

test("a profile's benchmark reads the series the area was read from", () => {
	const compared = (compareTo: string) =>
		(
			data(
				route(
					"POST",
					"/v1/areas:profile?geography=ward&codeYear=2023",
					context,
					{
						contentType: "application/json",
						text: JSON.stringify({
							codes: ["E05000001", "W05000001"],
							measures: ["party-votes"],
							compareTo,
						}),
					},
				),
			).results as Array<{
				value: number;
				comparison: { code?: string; value?: number; via?: string };
			}>
		)[0]!;
	const ward = compared("ward/E05000001");
	assert.equal(ward.value, 1000);
	assert.equal(ward.comparison.value, 400);
	assert.match(ward.comparison.via!, /party=lab/);
});

test("tells two datasets' series apart by the place's geography", () => {
	const ward = get(
		"/v1/data/party-votes/value?place=ward/E05000001&party=lab",
	);
	assert.equal(ward.status, 200);
	assert.equal((data(ward).answer as { value: number }).value, 400);
	const table = get("/v1/data/party-votes?party=lab");
	assert.equal(table.status, 409);
	const chosen = get("/v1/data/party-votes?party=lab&datasetId=general");
	assert.equal(chosen.status, 200);
});

test("lists measures with their dimensions and the series each member has", () => {
	const response = get("/v1/measures");
	const measures = data(response) as unknown as Array<{
		id: string;
		dimensions: Array<{ id: string; total?: string; members: unknown[] }>;
		series: Array<{ href: string }>;
	}>;
	const crime = measures.find((measure) => measure.id === "recorded-crimes")!;
	assert.deepEqual(crime.dimensions, [
		{
			id: "offence",
			label: "Offence",
			total: "total",
			members: [
				{ code: "total", label: "All recorded crime" },
				{ code: "burglary", label: "Burglary", parent: "total" },
				{ code: "robbery", label: "Robbery", parent: "total" },
			],
		},
	]);
	assert.deepEqual(
		crime.series.map((series) => series.href),
		[
			"/v1/data/recorded-crimes?offence=total",
			"/v1/data/recorded-crimes?offence=burglary",
			"/v1/data/recorded-crimes?offence=robbery",
		],
	);
	assert.ok(!measures.some((measure) => measure.id === "crime-burglary"));
});

test("finds a measure by a member's name and says which member to filter on", () => {
	const response = get("/v1/measures?q=burglary");
	const [first] = data(response) as unknown as Array<{
		id: string;
		matchedMembers?: Array<{
			dimension: string;
			member: string;
			href: string;
		}>;
	}>;
	assert.equal(first?.id, "recorded-crimes");
	assert.deepEqual(first?.matchedMembers, [
		{
			dimension: "offence",
			member: "burglary",
			label: "Burglary",
			href: "/v1/data/recorded-crimes?offence=burglary",
		},
	]);
});

test("reads a measure in a query parameter with dimension filters as one series", () => {
	const resolved = resolveDimensionRequest(
		"/v1/attribution?measure=recorded-crimes&offence=burglary",
		context,
	);
	assert.equal(resolved.kind, "rewritten");
	if (resolved.kind !== "rewritten")
		throw new Error("Expected a rewritten request");
	assert.equal(resolved.url, "/v1/attribution?measure=recorded-crimes");
	for (const query of [
		"measure=recorded-crimes&offence=burglary",
		"measure=recorded-crimes&dimensions%5Boffence%5D=burglary",
	]) {
		const response = get(`/v1/attribution?${query}`);
		assert.equal(response.status, 200, query);
		assert.equal(
			response.headers?.["content-location"],
			"/v1/attribution?measure=recorded-crimes&offence=burglary",
		);
		assert.deepEqual(resourceIds(response), ["crime"]);
	}
	// A dimension left out takes its total, as in a path.
	const total = get("/v1/attribution?measure=recorded-crimes");
	assert.equal(total.status, 200);
	assert.equal(
		total.headers?.["content-location"],
		"/v1/attribution?measure=recorded-crimes",
	);
});

test("keeps public measure ids when resolving other measure-query paths", () => {
	const resolved = resolveDimensionRequest(
		"/v1/example?measure=recorded-crimes&offence=burglary",
		context,
	);
	assert.equal(resolved.kind, "rewritten");
	if (resolved.kind !== "rewritten")
		throw new Error("Expected a rewritten request");
	assert.equal(resolved.url, "/v1/example?measure=recorded-crimes");
	assert.equal(resolved.read[0]?.series.dimensions.offence, "burglary");
});

test("resolves default dimensions even when the catalogue id matches", () => {
	const matchingCatalog = {
		...catalog,
		measures: catalog.measures.map((measure) =>
			measure.id === "crime-total"
				? { ...measure, id: "recorded-crimes" }
				: measure,
		),
	};
	const resolved = resolveDimensionRequest(
		"/v1/example?measure=recorded-crimes",
		{
			...context,
			dataCatalog: matchingCatalog,
		},
	);
	assert.equal(resolved.kind, "rewritten");
	if (resolved.kind !== "rewritten")
		throw new Error("Expected a rewritten request");
	assert.equal(resolved.read[0]?.series.dimensions.offence, "total");
	assert.equal(
		resolveDimensionRequest("/v1/example?measure=population", context).kind,
		"unchanged",
	);
});

test("resolves relationship readiness from the selected dimensional series", () => {
	const url =
		"/v1/relationships?from=ward/2023-05-uk-bgc&to=ward/2025-01-en-ward&measure=recorded-crimes&offence=burglary";
	const resolved = resolveDimensionRequest(url, context);
	assert.equal(resolved.kind, "rewritten");
	if (resolved.kind !== "rewritten")
		throw new Error("Expected a rewritten request");
	assert.equal(
		resolved.url,
		"/v1/relationships?from=ward%2F2023-05-uk-bgc&to=ward%2F2025-01-en-ward&measure=recorded-crimes",
	);
	const response = get(url);
	assert.equal(response.status, 200);
	const readiness = data(response).measureReadiness as {
		measure: { id: string };
		publishedSourcePartitions: Array<{ datasetId: string }>;
	};
	assert.equal(readiness.measure.id, "recorded-crimes");
	assert.equal(readiness.publishedSourcePartitions[0]?.datasetId, "crime");
	assert.doesNotMatch(
		JSON.stringify(response.body),
		/\/v1\/(?:data|measures)\/crime-burglary/,
	);
});

test("applies a filter to each listed measure that has the dimension", () => {
	const response = get(
		"/v1/attribution?measure=recorded-crimes&measure=population&offence=burglary",
	);
	assert.equal(response.status, 200);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/attribution?measure=recorded-crimes&measure=population&offence=burglary",
	);
	const ids = resourceIds(response);
	assert.ok(ids.includes("crime"));
	assert.ok(ids.length > 1);
	// A dimension none of them has is still refused.
	const none = get(
		"/v1/attribution?measure=population&measure=recorded-crimes&party=lab",
	);
	assert.equal(none.status, 400);
	assert.equal((none.body as { code?: string }).code, "unknown_dimension");
});

test("accepts a reviewed alias in a query parameter", () => {
	const response = get("/v1/attribution?measure=burglary-reports");
	assert.equal(response.status, 200);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/attribution?measure=recorded-crimes&offence=burglary",
	);
	assert.deepEqual(resourceIds(response), ["crime"]);
	const conflict = get(
		"/v1/attribution?measure=burglary-reports&offence=robbery",
	);
	assert.equal(conflict.status, 400);
});

test("rejects a retired measure id in a query parameter", () => {
	for (const [url] of [
		["/v1/attribution?measure=crime-burglary", "crime-burglary"],
		[
			"/v1/attribution?measure=recorded-crimes&measure=Crime%20Burglary",
			"Crime Burglary",
		],
		[
			"/v1/relationships?from=ward/2023-05-uk-bgc&to=ward/2025-01-en-ward&measure=crime-burglary",
			"crime-burglary",
		],
	] as const) {
		const response = get(url);
		assert.equal(response.status, 404, url);
		assert.deepEqual(response.body, {
			type: "https://api.ukdataatlas.com/problems/not-found",
			title: "Not Found",
			status: 404,
			detail: "No published measure matches that id.",
		});
	}
});

test("refuses an unknown dimension or member in a measure query parameter", () => {
	const member = get("/v1/attribution?measure=recorded-crimes&offence=arson");
	assert.equal(member.status, 400);
	assert.equal(
		(member.body as { code?: string }).code,
		"unknown_dimension_member",
	);
	assert.deepEqual((member.body as { members?: string[] }).members, [
		"total",
		"burglary",
		"robbery",
	]);
	const dimension = get("/v1/attribution?measure=population&offence=theft");
	assert.equal(dimension.status, 400);
	assert.equal(
		(dimension.body as { code?: string }).code,
		"unknown_dimension",
	);
	const many = get("/v1/attribution?measure=recorded-crimes&offence=*");
	assert.equal(many.status, 409);
	assert.equal((many.body as { code?: string }).code, "ambiguous_dimension");
});

test("chooses between datasets of a measure with datasetId", () => {
	const ambiguous = get("/v1/attribution?measure=party-votes&party=lab");
	assert.equal(ambiguous.status, 409);
	assert.equal(
		(ambiguous.body as { code?: string }).code,
		"ambiguous_dimension",
	);
	const response = get(
		"/v1/attribution?measure=party-votes&measure=recorded-crimes&datasetId=general",
	);
	assert.equal(response.status, 200);
	assert.deepEqual(resourceIds(response).sort(), ["crime", "general"]);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/attribution?datasetId=general&measure=party-votes&measure=recorded-crimes",
	);
});
