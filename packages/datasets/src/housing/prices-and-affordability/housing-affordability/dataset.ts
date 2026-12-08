import type { IndicatorDataset } from "../../../types/indicator.ts";
import { defineDataset } from "../../../declaration/dataset.ts";
import { measure } from "../../../declaration/measures.ts";
import { periods } from "../../../declaration/statistics.ts";
import { yearParts } from "../../../declaration/yearParts.ts";
import { averageIndicator } from "../../../data/new-datasets/aggregate.ts";

export const housingAffordability = defineDataset<
	IndicatorDataset<"housing-affordability">
>({
	id: "housing-affordability",
	topic: "prices-and-affordability",
	boundary: { type: "localAuthority", year: 2025 },
	coverageCountries: ["GB-ENG", "GB-WLS"],
	related: ["earnings-and-income"],
	guide: {
		title: "House price to residence-based earnings ratio",
		about: "How many years of typical local earnings it would take to buy a typical home in each local authority. A ratio of 10 means the median home costs ten times the median full-time salary of residents.",
	},
	mapName: "Housing Affordability",
	source: {
		name: "House price to residence-based earnings ratio",
		publisher: "Office for National Statistics",
		sourceUrl:
			"https://www.ons.gov.uk/peoplepopulationandcommunity/housing/datasets/ratioofhousepricetoresidencebasedearningslowerquartileandmedian",
		year: "2025",
		licence: "Open Government Licence v3.0",
		licenceUrl:
			"http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
		attribution:
			"Office for National Statistics. Contains public sector information licensed under the Open Government Licence v3.0.",
		description:
			"Ratio of the median price paid for existing dwellings to median gross annual residence-based earnings, by local authority district.",
		cadence: "annual",
		notes: [],
	},
	ingestion: {
		minimumDataRecords: 300,
		expectedBoundaryYears: [2025],
	},
	placeHeadline: {
		places: ["localAuthority"],
		order: 20,
		label: "Housing affordability",
		about: "Median house price as a multiple of median earnings",
		format: { kind: "decimal", digits: 1, suffix: "×" },
	},
	statistics: {
		payload: {
			parts: yearParts(
				"housing-affordability",
				"localAuthority",
				2025,
				{ coverageCountries: ["GB-ENG", "GB-WLS"] },
				["2025"],
			),
			code: "code",
		},
		name: "name",
		period: () => periods.year(2025),
		measures: [
			measure(
				"house-price-to-earnings-ratio",
				"House price to earnings ratio",
				"ratio",
				"ratio",
				"none",
				"Median price of existing dwellings divided by median gross annual residence-based earnings.",
			),
		],
		fields: [{ path: "value", measure: "house-price-to-earnings-ratio" }],
		direct: {
			only: true,
			read: async (reader) =>
				(await import("./source.ts")).readHousingAffordability(reader),
		},
	},
	display: {
		label: "Housing Affordability [2025]",
		year: 2025,
		card: {
			heading: "House price to earnings",
			source: "Source and methodology are available in the data catalogue.",
			secondaryText: "Median ratio",
			hoverRecord: true,
		},
		measures: [
			{
				id: "value",
				label: "Ratio",
				field: "value",
				colorRange: { min: 4, max: 14 },
				legend: {
					min: 0,
					max: 20,
					format: { kind: "decimal", digits: 0, suffix: "×" },
				},
				card: { unit: "× earnings", digits: 1, maximum: 20 },
			},
		],
		aggregation: { scope: "any", aggregate: averageIndicator },
	},
});
