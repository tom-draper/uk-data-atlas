import assert from "node:assert/strict";
import { test } from "vitest";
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
});
