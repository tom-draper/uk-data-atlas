import { describe, expect, it } from "vitest";
import {
	datasetIsNeeded,
	datasetLoadPriority,
	datasetPayloadKeys,
} from "@/lib/datasets/useDatasets";
import { DEFAULT_VISIBILITY } from "@/lib/context/ChartVisibilityContext";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets";
import { getChartDefinitions } from "@/lib/datasets/types";

const definitionFor = (type: string) => {
	const definition = CHART_DATASET_DEFINITIONS.find((d) => d.type === type);
	if (!definition) throw new Error(`No dataset definition for ${type}`);
	return definition;
};

/** Datasets whose every card is hidden until the user turns one on. */
const hiddenByDefault = CHART_DATASET_DEFINITIONS.filter(
	(definition) =>
		!getChartDefinitions(definition).some(
			(chart) => DEFAULT_VISIBILITY[chart.key],
		),
);

describe("datasetIsNeeded", () => {
	it("fetches a dataset whose card is shown", () => {
		expect(
			datasetIsNeeded(
				definitionFor("local-election"),
				DEFAULT_VISIBILITY,
			),
		).toBe(true);
	});

	it("skips a dataset with no visible card and nothing on the map", () => {
		for (const definition of hiddenByDefault) {
			expect(datasetIsNeeded(definition, DEFAULT_VISIBILITY)).toBe(false);
		}
	});

	// A link carries the visualisation, not the reader's chart settings, so the
	// dataset the map is drawing has to load whether or not its card is shown.
	// These are the datasets whose cards ship hidden, and so the ones that used
	// to open as an empty map.
	it("fetches the dataset the map is drawing even while its card is hidden", () => {
		expect(hiddenByDefault.map((d) => d.type).sort()).toEqual([
			"adult-social-care-outcomes",
			"brexit-constituency",
			"council-tax",
			"gas-consumption",
			"general-health",
			"housing-tenure",
			"local-government-finance",
			"net-additional-dwellings",
			"nimdm",
			"planning-applications",
			"public-health",
			"pupil-absence",
			"school-performance-disadvantage",
			"simd",
			"unemployment",
			"waste",
			"wimd",
			"workplace-income",
		]);

		for (const definition of hiddenByDefault) {
			expect(
				datasetIsNeeded(
					definition,
					DEFAULT_VISIBILITY,
					definition.type,
				),
			).toBe(true);
		}
	});

	it("does not fetch the rest just because one dataset is active", () => {
		const active = "brexit-constituency";
		for (const definition of hiddenByDefault) {
			if (definition.type === active) continue;
			expect(
				datasetIsNeeded(definition, DEFAULT_VISIBILITY, active),
			).toBe(false);
		}
	});

	it("respects a card the reader has turned on", () => {
		const definition = definitionFor("simd");
		const key = getChartDefinitions(definition)[0]!.key;
		expect(
			datasetIsNeeded(definition, {
				...DEFAULT_VISIBILITY,
				[key]: true,
			}),
		).toBe(true);
	});

	it("prioritises the active map, then visible cards", () => {
		const active = definitionFor("simd");
		const visible = definitionFor("local-election");
		expect(datasetLoadPriority(active, active.type)).toBe(0);
		expect(datasetLoadPriority(visible)).toBe(1);
	});
});

describe("datasetPayloadKeys", () => {
	it("fetches only a value card's year", () => {
		expect(datasetPayloadKeys(definitionFor("ghg-emissions"))).toEqual([
			"2024",
		]);
	});

	// Its history comes from `/data/measures`, not from the payload.
	it("fetches only a history card's year", () => {
		expect(datasetPayloadKeys(definitionFor("income"))).toEqual(["2025"]);
		expect(
			datasetPayloadKeys(definitionFor("income"), {
				datasetType: "income",
				datasetYear: 2018,
			}),
		).toEqual(["2018", "2025"]);
	});

	// A shared link can name any year, and the map reads it by that key.
	it("adds the year the map is drawing", () => {
		expect(
			datasetPayloadKeys(definitionFor("ghg-emissions"), {
				datasetType: "ghg-emissions",
				datasetYear: 2010,
			}),
		).toEqual(["2010", "2024"]);
	});

	it("keeps the URL when the map draws the card's own year", () => {
		expect(
			datasetPayloadKeys(definitionFor("ghg-emissions"), {
				datasetType: "ghg-emissions",
				datasetYear: 2024,
			}),
		).toEqual(["2024"]);
	});

	it("loads each published Regional GDP tier for the active year", () => {
		expect(
			datasetPayloadKeys(definitionFor("regional-gdp"), {
				datasetType: "regional-gdp",
				datasetYear: 2019,
			}),
		).toEqual(["2019", "2023", "itl1-2019", "itl2-2019"]);
	});

	it("fetches every year for charts that may read them", () => {
		for (const type of ["house-price", "ethnicity", "general-election"])
			expect(datasetPayloadKeys(definitionFor(type))).toBeNull();
	});

	it("leaves region-chunked datasets whole", () => {
		expect(datasetPayloadKeys(definitionFor("fuel-poverty"))).toBeNull();
	});
});
