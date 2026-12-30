import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BoundaryScale from "@/components/legend/BoundaryScale";
import LegendPanel from "@/components/legend/LegendPanel";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { SCALE_GEOGRAPHIES } from "@/lib/conversion/types";
import { useBoundaryScale } from "@/lib/conversion/useBoundaryScale";
import { EMPTY_BOUNDARY_DATA } from "@/lib/data/boundaries/propertyLoader";
import type {
	Dataset,
	Datasets,
	LocalElectionDataset,
	SelectedArea,
} from "@/lib/types";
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
	clickedArea: SelectedArea | null = null,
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
			clickedArea,
		});
	}
	return renderToStaticMarkup(createElement(LegendWithBoundaryScale));
}

it("shows the new dataset's published scale before conversions load", () => {
	state.aggregates = {
		"local-election": { 2024: { partyVotes: { LAB: 100 } } },
	};
	const wardLegend = renderLegend();
	const authorityLegend = renderLegend({
		id: "income2025",
		type: "income",
		year: 2025,
		boundaryType: "localAuthority",
		boundaryYear: 2025,
		data: {},
	});

	for (const [html, label] of [
		[wardLegend, "Ward"],
		[authorityLegend, "Local authority"],
	]) {
		expect(html).toContain('aria-label="Boundary scale" aria-busy="true"');
		const rows =
			html.match(/<button\b[^>]*role="radio".*?<\/button>/g) ?? [];
		const selected = rows.filter((row) =>
			row.includes('aria-checked="true"'),
		);
		expect(selected).toHaveLength(1);
		expect(selected[0]).toContain(`>${label}</span>`);
		expect(selected[0]).not.toContain("disabled");
		expect(rows.filter((row) => row.includes('disabled=""'))).toHaveLength(
			SCALE_GEOGRAPHIES.length - 1,
		);
	}
});

it("keeps the constituency Brexit estimates on their published boundaries", () => {
	const html = renderLegend({
		type: "brexit-constituency",
		boundaryType: "constituency",
		boundaryYear: 2015,
		id: "brexit-constituency",
		year: 2016,
		data: {},
		results: {},
	});

	expect(html).toContain('aria-label="Boundary scale"');
	expect(html).not.toContain('aria-busy="true"');
	expect(html.match(/role="radio" aria-checked="true"/g)).toHaveLength(1);
	expect(
		html.match(/role="radio" aria-checked="false" disabled/g),
	).toHaveLength(SCALE_GEOGRAPHIES.length - 1);
});

it("checks conversions for the official Brexit results", () => {
	const html = renderLegend({
		type: "brexit",
		boundaryType: "localAuthority",
		boundaryYear: 2016,
		id: "brexit",
		year: 2016,
		data: {},
		results: {},
	});

	expect(html).toContain('aria-label="Boundary scale" aria-busy="true"');
});

it("switches Regional GDP between published tiers of the same year", () => {
	const itl3 = {
		id: "regional-gdp-itl32023",
		type: "regional-gdp",
		year: 2023,
		boundaryType: "itl3",
		boundaryYear: 2025,
		data: {},
	} as const;
	const itl1 = {
		...itl3,
		id: "regional-gdp-itl12023",
		boundaryType: "itl1",
		data: {
			TLC: {
				itlCode: "TLC",
				itlName: "North East",
				gdpMillionGbp: 120,
				gvaMillionGbp: 100,
			},
		},
	} as const;
	const tiers = {
		2023: itl3,
		"itl1-2023": itl1,
		"itl2-2023": {
			...itl3,
			id: "regional-gdp-itl22023",
			boundaryType: "itl2",
		},
	} satisfies Datasets["regional-gdp"];

	function Scale({ chooseItl1 }: { chooseItl1: boolean }) {
		const { dataset: drawn, scale } = useBoundaryScale(
			itl3,
			DEFAULT_MAP_OPTIONS,
			undefined,
			tiers,
		);
		const [selected, setSelected] = useState(false);
		if (chooseItl1 && !selected) {
			scale?.select("itl1");
			setSelected(true);
		}
		if (selected) expect(drawn).toEqual({ ...itl1, id: itl3.id });
		return scale && createElement(BoundaryScale, { scale });
	}

	const original = renderToStaticMarkup(
		createElement(Scale, { chooseItl1: false }),
	);
	const switched = renderToStaticMarkup(
		createElement(Scale, { chooseItl1: true }),
	);
	const rows = switched.match(/<button\b.*?<\/button>/g);
	expect(original).toContain('aria-label="Boundary scale"');
	expect(original).toMatch(/aria-checked="true"[^>]*>.*?ITL3<\/span>/);
	expect(rows?.[0]).toMatch(/aria-checked="true"[^>]*>.*?ITL1<\/span>/);
	expect(rows?.[1]).toMatch(
		/aria-checked="false" title="Published.*?>ITL2<\/span>/,
	);
	expect(rows?.at(-1)).toMatch(/disabled="".*?>LSOA<\/span>/);
});

it("keeps LSOA at the bottom when the conversion response omits it", () => {
	const html = renderToStaticMarkup(
		createElement(BoundaryScale, {
			scale: {
				published: "ward",
				current: "ward",
				converted: false,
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
	it("keeps the boundary scale visible while party totals are loading", () => {
		const html = renderLegend();
		expect(html).toContain('aria-label="Boundary scale"');
		expect(html).not.toContain("Turnout");
	});
	it("starts General Election on its published constituency boundaries", () => {
		const html = renderLegend({
			id: "general-election-2024",
			type: "general-election",
			year: 2024,
			boundaryType: "constituency",
			boundaryYear: 2024,
			partyInfo: [],
			data: {},
			results: {},
		});
		expect(html).toContain('aria-label="Boundary scale" aria-busy="true"');
		expect(html).toMatch(
			/aria-checked="true"[^>]*>.*?>Constituency<\/span>/,
		);
		expect(html).toMatch(/disabled="".*?>LSOA<\/span>/);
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
		const html = renderLegend();
		expect(html).toContain('aria-label="Boundary scale"');
		expect(html).not.toContain("category-legend-LAB");
	});
});

describe("title and clicked area", () => {
	const pay = {
		id: "income2025",
		type: "income",
		year: 2025,
		boundaryType: "localAuthority",
		boundaryYear: 2025,
		data: {
			E1: { annual: { median: 30000 } },
			E2: { annual: { median: 90000 } },
		},
	} as unknown as Dataset;
	const options = {
		...DEFAULT_MAP_OPTIONS,
		income: {
			...DEFAULT_MAP_OPTIONS.income,
			measure: "annualMedian",
			colorRange: { min: 20000, max: 40000 },
		},
	};
	const area = (code: string) =>
		({
			type: "localAuthority",
			code,
			name: "Testshire",
		}) as unknown as SelectedArea;
	const marker = /data-legend-marker=""[^>]*style="top:([\d.]+)%/;

	it("names the mapped dataset and its period", () => {
		const html = renderLegend(pay, options);
		expect(html).toMatch(/data-legend-title="".*?Income.*?2025/);
		expect(html).not.toContain("data-legend-marker");
	});
	it("marks the clicked area where the colours put its figure", () => {
		const html = renderLegend(pay, options, area("E1"));
		expect(html).toContain("Testshire");
		expect(html).toContain("£30,000");
		expect(Number(marker.exec(html)?.[1])).toBeCloseTo(50);
	});
	it("holds a figure beyond the colour range at the end of the bar", () => {
		const html = renderLegend(pay, options, area("E2"));
		expect(Number(marker.exec(html)?.[1])).toBeCloseTo(4);
	});
	it("marks nothing for an area without a figure", () => {
		const html = renderLegend(pay, options, area("E3"));
		expect(html).not.toContain("Testshire");
		expect(html).not.toContain("data-legend-marker");
	});
	it("names the winner without marking a category legend", () => {
		state.aggregates = {
			"local-election": { 2024: { partyVotes: { LAB: 100 } } },
		};
		const html = renderLegend(dataset, DEFAULT_MAP_OPTIONS, {
			...area("E1"),
			type: "ward",
		} as SelectedArea);
		expect(html).toContain("Testshire");
		expect(html).not.toContain("data-legend-marker");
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

describe.each(["income", "workplace-income"] as const)("%s legend", (type) => {
	const pay = {
		id: `${type}2025`,
		type,
		year: 2025,
		boundaryType: "localAuthority",
		boundaryYear: 2025,
		data: {},
	} as const;

	it.each([
		["annualMedian", "Median", "Annual"],
		["annualMean", "Mean", "Annual"],
		["hourlyMedian", "Median", "Hourly"],
		["hourlyMean", "Mean", "Hourly"],
	])("shows independent selections for %s", (measure, statistic, period) => {
		const html = renderLegend(pay, {
			...DEFAULT_MAP_OPTIONS,
			[type]: { ...DEFAULT_MAP_OPTIONS[type], measure },
		});
		expect(html).toContain('role="group" aria-label="Pay statistic"');
		expect(html).toContain('role="group" aria-label="Pay period"');
		// The colour range, both pay controls and the scale each have a glass panel.
		expect(html.match(/<filter id="glass-distortion-/g)).toHaveLength(4);
		const pressed = [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)/g)];
		expect(pressed.map(([, label]) => label)).toEqual([statistic, period]);
		expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
	});
});
