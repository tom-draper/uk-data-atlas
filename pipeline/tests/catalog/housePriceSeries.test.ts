import { expect, test } from "vitest";
import { measureSeriesKey, unitDefinitionFor } from "@uk-data-atlas/measures";
import { compileHousePrice } from "../../src/catalog/housePrice.ts";
import type { CatalogManifest } from "../../src/catalog/manifest.ts";
import { sha256 } from "../../src/catalog/values.ts";
import { fixtureRows } from "./rowFixtures.ts";

const manifest = {
	manifestPath: "manifest.json",
	datasets: [{ id: "house-price" }],
} as CatalogManifest;

test("house price observations use their canonical identity and matching hash", () => {
	const rows = fixtureRows([
		{
			dataset: "house-price",
			measure: "house-price-median",
			geography: "ward",
			release: "2020-uk-bfc",
			periods: { "2022": { E05000001: 150000 } },
		},
	]);
	const {
		artifact: { contentHash, ...artifact },
	} = compileHousePrice(manifest, rows, "median");
	expect(artifact.measureId).toBe(
		measureSeriesKey({ measure: "house-price-median" }),
	);
	expect(contentHash).toBe(sha256(JSON.stringify(artifact)));
});

test.each(["median", "mean"] as const)(
	"publishes %s prices through the last full calendar year",
	(statistic) => {
		const rows = fixtureRows([
			{
				dataset: "house-price",
				measure: `house-price-${statistic}`,
				geography: "ward",
				release: "2020-uk-bfc",
				periods: {
					"2022": { E05000001: 150000 },
					"2023": { E05000001: 160000 },
				},
			},
		]);
		const { measure, artifact } = compileHousePrice(
			manifest,
			rows,
			statistic,
		);
		expect(measure.sources[0]?.periods).toEqual(["2022"]);
		expect(measure.aggregation.available).toBe(false);
		expect(artifact.periods[0]?.records[0]?.value).toBe(150000);
	},
);

test("publishes the sales behind the prices as a count that adds up", () => {
	const rows = fixtureRows([
		{
			dataset: "house-price",
			measure: "house-price-sales",
			geography: "ward",
			release: "2020-uk-bfc",
			periods: { "2022": { E05000001: 42 } },
		},
	]);
	const { measure, artifact } = compileHousePrice(manifest, rows, "sales");
	expect(measure).toMatchObject({
		id: "house-price-sales",
		valueKind: "count",
		aggregation: { kind: "extensive", available: true },
		availability: { aggregation: true },
	});
	expect(artifact.periods[0]?.records[0]?.value).toBe(42);
	expect(unitDefinitionFor(measure.unit).code).toBe("1");
});
