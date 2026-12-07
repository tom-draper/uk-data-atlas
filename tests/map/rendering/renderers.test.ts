import { describe, expect, it, vi } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import {
	renderCustomPoints,
	renderGeneralElection,
	renderLocalElection,
	renderNumericDataset,
	renderPopulationView,
	type MapRenderContext,
} from "@/lib/map/rendering";
import { getSequentialColorExpression } from "@/lib/map/colorScale/datasetColors";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets";
import { declaredMapView } from "@/lib/datasets/declared";

const lifeExpectancyDefinition = CHART_DATASET_DEFINITIONS.find(
	({ type }) => type === "life-expectancy",
)!;

const childPovertyDefinition = CHART_DATASET_DEFINITIONS.find(
	({ type }) => type === "child-poverty",
)!;

// The recipes only need a MapRenderContext, so they can be exercised without a
// MapLibre map behind them.
const fakeContext = (codeProp = "LAD25CD") => {
	const layerManager = {
		render: vi.fn(),
		paintBoundaries: vi.fn(),
		clearPointLayers: vi.fn(),
		clearBoundaryData: vi.fn(),
	};
	const featureBuilder = {
		formatBoundaryGeoJson: vi.fn((features: unknown) => ({
			type: "FeatureCollection",
			features,
		})),
		buildValueFeatures: vi.fn(
			(
				_features: unknown,
				_codeProp: string,
				_valueFor: (code: string, feature: unknown) => number | null,
			) => [],
		),
		buildElectionWinnerFeatures: vi.fn(() => []),
		buildElectionPercentageFeatures: vi.fn(() => []),
		buildPointCollection: vi.fn(() => ({
			type: "FeatureCollection",
			features: [],
		})),
		getFeatureAreaSqKm: vi.fn(() => 2),
	};
	const eventHandler = { setupEventHandlers: vi.fn() };

	const ctx = {
		layerManager,
		eventHandler,
		featureBuilder,
		codeProp: vi.fn(() => codeProp),
		transformed: vi.fn(
			(
				_boundary: unknown,
				_dataset: unknown,
				_mode: string,
				build: () => unknown,
			) => build(),
		),
	} as unknown as MapRenderContext;

	return { ctx, layerManager, featureBuilder, eventHandler };
};

const geojson = { type: "FeatureCollection", features: [] } as never;

describe("renderLocalElection", () => {
	const dataset = {
		data: {
			E05000001: { partyVotes: { LAB: 10, CON: 4 }, turnoutPercent: 65 },
		},
		results: { E05000001: "LAB" },
		partyInfo: [{ key: "LAB" }, { key: "CON" }],
	} as never;

	it("paints winners and binds events against the ward code property", () => {
		const { ctx, layerManager, featureBuilder, eventHandler } =
			fakeContext("WD25CD");

		renderLocalElection(ctx, geojson, dataset, DEFAULT_MAP_OPTIONS);

		expect(ctx.codeProp).toHaveBeenCalledWith("ward", []);
		expect(
			featureBuilder.buildElectionWinnerFeatures,
		).toHaveBeenCalledOnce();
		expect(layerManager.paintBoundaries).toHaveBeenCalledOnce();
		expect(eventHandler.setupEventHandlers).toHaveBeenCalledWith(
			(dataset as { data: unknown }).data,
			"WD25CD",
		);
	});

	it("switches to percentage layers when a party is selected", () => {
		const { ctx, layerManager, featureBuilder } = fakeContext("WD25CD");

		renderLocalElection(ctx, geojson, dataset, {
			...DEFAULT_MAP_OPTIONS,
			"local-election": {
				...DEFAULT_MAP_OPTIONS["local-election"],
				mode: "percentage",
				selected: "LAB",
			},
		} as never);

		expect(
			featureBuilder.buildElectionPercentageFeatures,
		).toHaveBeenCalledOnce();
		expect(layerManager.paintBoundaries).toHaveBeenCalledOnce();
	});

	it("renders turnout with the selected heatmap theme", () => {
		const { ctx, layerManager, featureBuilder } = fakeContext("WD25CD");

		renderLocalElection(ctx, geojson, dataset, {
			...DEFAULT_MAP_OPTIONS,
			theme: { id: "plasma" },
			"local-election": {
				...DEFAULT_MAP_OPTIONS["local-election"],
				metric: "turnout",
				turnoutRange: { min: 20, max: 80 },
			},
		} as never);

		expect(featureBuilder.buildValueFeatures).toHaveBeenCalledOnce();
		const turnoutFor = featureBuilder.buildValueFeatures.mock.calls[0][2];
		expect(turnoutFor("E05000001", {})).toBe(65);
		expect(layerManager.paintBoundaries.mock.calls[0][1].color).toEqual(
			getSequentialColorExpression({ min: 20, max: 80 }, "plasma"),
		);
		expect(ctx.transformed).toHaveBeenCalledWith(
			geojson,
			dataset,
			"local-election:turnout",
			expect.any(Function),
		);
	});

	it("keys the transform cache on the excluded parties", () => {
		const { ctx } = fakeContext("WD25CD");

		renderLocalElection(ctx, geojson, dataset, DEFAULT_MAP_OPTIONS);
		renderLocalElection(ctx, geojson, dataset, {
			...DEFAULT_MAP_OPTIONS,
			"local-election": {
				...DEFAULT_MAP_OPTIONS["local-election"],
				excluded: ["CON"],
			},
		} as never);

		const modes = (
			ctx.transformed as ReturnType<typeof vi.fn>
		).mock.calls.map((call) => call[2]);
		expect(modes).toEqual([
			"local-election:majority:",
			"local-election:majority:CON",
		]);
	});
});

it("renders converted General Election results using the county code", () => {
	const { ctx, featureBuilder, eventHandler } = fakeContext("CTYUA25CD");
	const data = {
		E10000001: { partyVotes: { LAB: 10 }, turnoutPercent: 65 },
	};
	renderGeneralElection(
		ctx,
		geojson,
		{
			boundaryType: "countyAndUnitaryAuthority",
			data,
			results: { E10000001: "LAB" },
			partyInfo: [{ key: "LAB", name: "Labour" }],
		} as never,
		DEFAULT_MAP_OPTIONS,
	);

	expect(ctx.codeProp).toHaveBeenCalledWith("countyAndUnitaryAuthority", []);
	expect(featureBuilder.buildElectionWinnerFeatures).toHaveBeenCalledWith(
		[],
		"CTYUA25CD",
		expect.any(Function),
	);
	expect(eventHandler.setupEventHandlers).toHaveBeenCalledWith(
		data,
		"CTYUA25CD",
	);
});

describe("renderPopulationView", () => {
	it("divides ward population by the feature's own area", () => {
		const { ctx, featureBuilder } = fakeContext("WD25CD");
		const dataset = {
			data: { E05000001: { males: { "30": 60 }, females: { "30": 40 } } },
		} as never;

		renderPopulationView(
			ctx,
			geojson,
			dataset,
			DEFAULT_MAP_OPTIONS,
			declaredMapView("population", "density")!,
		);

		const valueFor = featureBuilder.buildValueFeatures.mock.calls[0][2];
		// 100 people over the fake builder's 2 km².
		expect(valueFor("E05000001", {})).toBe(50);
		expect(valueFor("missing", {})).toBeNull();
	});
});

describe("renderNumericDataset", () => {
	it("reads the configured value key and skips uncovered areas", () => {
		const { ctx, featureBuilder } = fakeContext();
		const dataset = {
			type: "child-poverty",
			boundaryType: "localAuthority",
			data: { E06000001: { childPovertyRate: 25 } },
		} as never;

		renderNumericDataset(
			ctx,
			geojson,
			dataset,
			DEFAULT_MAP_OPTIONS,
			childPovertyDefinition.map!,
		);

		expect(ctx.codeProp).toHaveBeenCalledWith("localAuthority", []);
		const valueFor = featureBuilder.buildValueFeatures.mock.calls[0][2];
		expect(valueFor("E06000001", {})).toBe(25);
		expect(valueFor("missing", {})).toBeNull();
	});

	it("uses a data-derived range until a legend adjustment is configured", () => {
		const { ctx, layerManager } = fakeContext();
		const dataset = {
			type: "child-poverty",
			boundaryType: "localAuthority",
			data: { E06000001: { value: 25 } },
		} as never;
		const map = {
			valueKey: "value",
			colorRange: { min: 20, max: 80 },
			getColorRange: () => ({ min: 40, max: 60 }),
		};
		const initialOptions = {
			...DEFAULT_MAP_OPTIONS,
			"child-poverty": {
				measure: "rate",
				colorRange: { min: 20, max: 80 },
			},
		};

		renderNumericDataset(ctx, geojson, dataset, initialOptions, map);
		expect(layerManager.render.mock.calls[0][0].colorExpression).toEqual(
			getSequentialColorExpression({ min: 40, max: 60 }, "viridis"),
		);

		renderNumericDataset(
			ctx,
			geojson,
			dataset,
			{
				...initialOptions,
				"child-poverty": {
					measure: "rate",
					colorRange: { min: 45, max: 55 },
				},
			},
			map,
		);
		expect(layerManager.render.mock.calls[1][0].colorExpression).toEqual(
			getSequentialColorExpression({ min: 45, max: 55 }, "viridis"),
		);
	});
});

describe("life expectancy map measures", () => {
	const dataset = {
		type: "life-expectancy",
		boundaryType: "localAuthority",
		data: {
			E06000001: { maleBirthLE: 70, femaleBirthLE: 80 },
			E06000002: { maleBirthLE: 72, femaleBirthLE: 84 },
		},
	} as never;
	const map = lifeExpectancyDefinition.map!;

	it("selects the requested value and derives its matching legend range", () => {
		const options = (measure: "average" | "male" | "female") => ({
			...DEFAULT_MAP_OPTIONS,
			"life-expectancy": {
				...DEFAULT_MAP_OPTIONS["life-expectancy"],
				measure,
			},
		});

		expect(map.valueFor?.(dataset, "E06000001", options("average"))).toBe(
			75,
		);
		expect(map.valueFor?.(dataset, "E06000001", options("male"))).toBe(70);
		expect(map.valueFor?.(dataset, "E06000001", options("female"))).toBe(
			80,
		);
		expect(map.getColorRange?.(dataset, options("average"))).toEqual({
			min: 75,
			max: 78,
		});
		expect(map.getColorRange?.(dataset, options("male"))).toEqual({
			min: 70,
			max: 72,
		});
		expect(map.getColorRange?.(dataset, options("female"))).toEqual({
			min: 80,
			max: 84,
		});
	});
});

describe("renderCustomPoints", () => {
	const points = [
		{ value: 1, lon: 0, lat: 51 },
		{ value: 2, lon: 0, lat: 52 },
	];
	const dataset = {
		points,
		pointStyle: { colorByValue: { 1: "#facc15", 2: "#f97316" } },
	} as never;

	it("clears the point layers when the filters leave nothing to draw", () => {
		const { ctx, layerManager } = fakeContext();

		renderCustomPoints(ctx, dataset, {
			...DEFAULT_MAP_OPTIONS,
			custom: {
				...DEFAULT_MAP_OPTIONS.custom,
				excludedPointValues: [1, 2],
			},
		} as never);

		expect(layerManager.clearPointLayers).toHaveBeenCalledOnce();
		expect(layerManager.render).not.toHaveBeenCalled();
	});

	it("draws the points before blanking the choropleth underneath", () => {
		const { ctx, layerManager, featureBuilder } = fakeContext();
		const order: string[] = [];
		layerManager.render.mockImplementation(() => order.push("render"));
		layerManager.clearBoundaryData.mockImplementation(() =>
			order.push("clear"),
		);

		renderCustomPoints(ctx, dataset, DEFAULT_MAP_OPTIONS);

		expect(order).toEqual(["render", "clear"]);
		expect(featureBuilder.buildPointCollection).toHaveBeenCalledWith(
			points,
			1,
			2,
			"viridis",
		);
	});
});
