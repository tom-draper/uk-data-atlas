import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BoundaryScale from "@/components/legend/BoundaryScale";
import LegendPanel from "@/components/legend/LegendPanel";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { useBoundaryScale } from "@/lib/conversion/useBoundaryScale";
import { EMPTY_BOUNDARY_DATA } from "@/lib/data/boundaries/propertyLoader";
import type { Dataset, Datasets, LocalElectionDataset } from "@/lib/types";
import type { LegendAggregates } from "@/components/legend/types";

const state = vi.hoisted(() => ({ aggregates: {} as LegendAggregates }));
vi.mock("@/components/legend/legendData", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("@/components/legend/legendData")
	>()),
	useLegendAggregates: () => state.aggregates,
}));

const dataset: LocalElectionDataset = {
	id: "local-election-2024",
	type: "local-election",
	year: 2024,
	boundaryType: "ward",
	boundaryYear: 2024,
	partyInfo: [],
	results: {},
	data: {
		E1: {
			ladCode: "E2",
			ladName: "Test",
			wardCode: "E1",
			wardName: "Test",
			totalVotes: 100,
			turnoutPercent: 50,
			electorate: 200,
			partyVotes: { LAB: 100 },
		},
	},
};

function renderLegend(
	activeDataset: Dataset = dataset,
	mapOptions = DEFAULT_MAP_OPTIONS,
) {
	function LegendWithBoundaryScale() {
		const { scale } = useBoundaryScale(activeDataset, mapOptions);
		return createElement(LegendPanel, {
			activeDataset,
			activeViz: {
				datasetId: activeDataset.id,
				datasetType: activeDataset.type,
				datasetYear: activeDataset.year,
			},
			mapOptions,
			onMapOptionsChange: () => {},
			mapManager: null,
			boundaryData: EMPTY_BOUNDARY_DATA,
			location: null,
			datasets: {} as Datasets,
			boundaryScale: scale,
		});
	}
	return renderToStaticMarkup(createElement(LegendWithBoundaryScale));
}

it.each([
	{ type: "brexit", boundaryType: "localAuthority", boundaryYear: 2016 },
	{
		type: "brexit-constituency",
		boundaryType: "constituency",
		boundaryYear: 2015,
	},
] as const)("shows the published boundary scale for $type", (boundary) => {
	const html = renderLegend({
		...boundary,
		id: boundary.type,
		year: 2016,
		data: {},
		results: {},
	});

	expect(html).toContain('aria-label="Boundary scale"');
	expect(html.match(/role="radio" aria-checked="true"/g)).toHaveLength(1);
	expect(
		html.match(/role="radio" aria-checked="false" disabled/g),
	).toHaveLength(5);
});

it("keeps LSOA at the bottom when the conversion response omits it", () => {
	const html = renderToStaticMarkup(
		createElement(BoundaryScale, {
			scale: {
				published: "ward",
				current: "ward",
				notches: [
					{
						geography: "constituency",
						state: "exact",
						exactShare: 1,
						coverage: 1,
						rules: ["sum"],
						bases: [],
					},
				],
				loading: false,
				select: () => {},
			},
		}),
	);

	const rows = html.match(/<button\b.*?<\/button>/g);
	expect(rows?.at(-1)).toMatch(/disabled="".*?>LSOA<\/span>/);
});

describe("legend loading", () => {
	beforeEach(() => {
		state.aggregates = {};
	});
	it("holds the entire election legend while party totals are loading", () => {
		expect(renderLegend()).toBe("");
	});
	it("shows party items and the metric toggle together once totals are ready", () => {
		state.aggregates = {
			"local-election": { 2024: { partyVotes: { LAB: 100 } } },
		};
		const html = renderLegend();
		expect(html).toContain("category-legend-LAB");
		expect(html).toContain("Turnout");
	});
	it("waits for the active year even when another year has totals", () => {
		state.aggregates = {
			"local-election": { 2023: { partyVotes: { LAB: 100 } } },
		};
		expect(renderLegend()).toBe("");
	});
});

describe("waste legend", () => {
	const waste: Extract<Dataset, { type: "waste" }> = {
		id: "waste2025",
		type: "waste",
		year: 2025,
		boundaryType: "localAuthority",
		boundaryYear: 2025,
		data: {},
	};
	it("lists every waste measure in one choice", () => {
		const html = renderLegend(waste);
		expect(html).toContain("Collected");
		expect(html).toContain("Collected per 100k");
		expect(html).toContain("Recycled");
		expect(html).toContain("Recycled per 100k");
		expect(html).toContain("Recycling %");
	});
	it("uses a percentage legend for recycling share", () => {
		const html = renderLegend(waste, {
			...DEFAULT_MAP_OPTIONS,
			waste: {
				measure: "recycling-share",
				colorRange: { min: 0, max: 100 },
			},
		});
		expect(html).toContain("100.0% recycled");
	});
});

describe("income legend", () => {
	const income: Extract<Dataset, { type: "income" }> = {
		id: "income2025",
		type: "income",
		year: 2025,
		boundaryType: "localAuthority",
		boundaryYear: 2025,
		data: {},
	};

	it.each([
		["annualMedian", "Median", "Annual"],
		["annualMean", "Mean", "Annual"],
		["hourlyMedian", "Median", "Hourly"],
		["hourlyMean", "Mean", "Hourly"],
	])("shows independent selections for %s", (measure, statistic, period) => {
		const html = renderLegend(income, {
			...DEFAULT_MAP_OPTIONS,
			income: { ...DEFAULT_MAP_OPTIONS.income, measure },
		});
		expect(html).toContain('role="group" aria-label="Pay statistic"');
		expect(html).toContain('role="group" aria-label="Pay period"');
		// The colour range and the two pay controls each have a glass panel.
		expect(html.match(/<filter id="glass-distortion-/g)).toHaveLength(3);
		const pressed = [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)/g)];
		expect(pressed.map(([, label]) => label)).toEqual([statistic, period]);
		expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
	});
});
