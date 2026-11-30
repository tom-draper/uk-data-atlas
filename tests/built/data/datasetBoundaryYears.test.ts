import { readAtlasPayload } from "@uk-data-atlas/catalogue/node";
import type { LifeExpectancyDataset } from "@uk-data-atlas/datasets";
import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import {
	BOUNDARY_CATALOG,
	type BoundaryType,
} from "@/lib/data/boundaries/catalog";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets";

/**
 * A chart card draws `boundaryData[dataset.boundaryType][dataset.boundaryYear]`.
 * When the catalogue has no release serving that year the lookup is `undefined`,
 * and nothing announces it: the card still renders, still aggregates to nothing,
 * and clicking it leaves whatever the map was already showing in place. The
 * failure looks exactly like a dead button, so assert the link here instead.
 */
describe("every chart dataset has a boundary to draw on", () => {
	for (const definition of CHART_DATASET_DEFINITIONS) {
		it(`${definition.type} resolves every boundary year it declares`, () => {
			const contents = JSON.parse(
				readAtlasPayload(
					process.cwd(),
					`dataset:${definition.precompiledFile}`,
				),
			) as Record<
				string,
				{ boundaryType: BoundaryType; boundaryYear: number }
			>;

			const unserved = Object.entries(contents)
				.filter(
					([, dataset]) =>
						!BOUNDARY_CATALOG[dataset.boundaryType]?.vintages[
							dataset.boundaryYear
						],
				)
				.map(
					([key, dataset]) =>
						`${key} wants ${dataset.boundaryType} ${dataset.boundaryYear}`,
				);

			expect(unserved).toEqual([]);
			// Parses the whole precompiled file, up to 17 MB, to read each
			// entry's boundary year; slow when the suite runs in parallel.
		}, 20_000);
	}
});

it("maps the published life expectancy estimates for Barnsley and Sheffield", () => {
	const definition = CHART_DATASET_DEFINITIONS.find(
		({ type }) => type === "life-expectancy",
	)!;
	const { le, hle } = JSON.parse(
		readAtlasPayload(
			process.cwd(),
			`dataset:${definition.precompiledFile}`,
		),
	) as Record<"le" | "hle", LifeExpectancyDataset>;
	const valueFor = definition.map!.valueFor!;

	for (const [dataset, barnsley, sheffield] of [
		[le, 79.15, 80.25],
		[hle, 55.25, 57.4],
	] as const) {
		expect(dataset.boundaryYear).toBe(2025);
		expect(valueFor(dataset, "E08000038", DEFAULT_MAP_OPTIONS)).toBeCloseTo(
			barnsley,
		);
		expect(valueFor(dataset, "E08000039", DEFAULT_MAP_OPTIONS)).toBeCloseTo(
			sheffield,
		);
	}
});
