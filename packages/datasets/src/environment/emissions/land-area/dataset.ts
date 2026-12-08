import type { LandAreaDataset } from "../../../types/landArea.ts";
import { defineDataset } from "../../../declaration/dataset.ts";
import { measure } from "../../../declaration/measures.ts";
import { yearParts } from "../../../declaration/yearParts.ts";

export const landArea = defineDataset<LandAreaDataset>({
	id: "land-area",
	topic: "emissions",
	guide: {
		title: "Land Area",
		about: "The official size of each local authority in hectares, measured by the Office for National Statistics. Land area is what population density is calculated from, so it excludes lakes, reservoirs and other inland water.",
	},
	sources: [{ name: "land-area", core: true }],
	source: {
		name: "Land Area",
		publisher: "Office for National Statistics",
		sourceUrl:
			"https://geoportal.statistics.gov.uk/datasets/standard-area-measurements-for-the-local-authority-districts-december-2024-in-the-uk",
		year: "2024",
		licence: "Open Government Licence v3.0",
		licenceUrl:
			"http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
		attribution:
			"Office for National Statistics. Contains public sector information licensed under the Open Government Licence v3.0.",
		description:
			"Standard Area Measurements by local authority district across the UK: land area excluding inland water, alongside the extent of the realm and inland water, in hectares.",
		cadence: "irregular",
		notes: [],
	},
	boundary: { type: "localAuthority", year: 2024 },
	coverageCountries: ["GB-ENG", "GB-WLS", "GB-SCT", "GB-NIR"],
	chartPending: true,
	ingestion: {
		minimumDataRecords: 361,
		expectedBoundaryYears: [2024],
	},
	statistics: {
		payload: {
			parts: yearParts(
				"land-area",
				"localAuthority",
				2024,
				{
					coverageCountries: ["GB-ENG", "GB-WLS", "GB-SCT", "GB-NIR"],
				},
				["2024"],
			),
			code: "ladCode",
		},
		name: "ladName",
		measures: [
			measure(
				"area",
				"Area",
				"hectares",
				"total",
				"sum",
				"Area of the boundary, in hectares.",
			),
		],
		dimensions: [
			{
				slug: "surface",
				label: "Surface",
				members: [
					{
						key: "extentHectares",
						code: "extent",
						label: "Extent to mean high water",
					},
					{
						key: "landHectares",
						code: "land",
						label: "Land",
						parent: "extentHectares",
					},
					{
						key: "inlandWaterHectares",
						code: "inland-water",
						label: "Inland water",
						parent: "extentHectares",
					},
				],
			},
		],
		fields: [{ path: "{surface}", measure: "area" }],
		// Read the statistics directly from the source CSV.
		direct: {
			only: true,
			read: async (reader) =>
				(await import("./source.ts")).readLandArea(reader),
		},
		derived: { landSquareKm: "Land hectares in square kilometres." },
		computed: {
			landSquareKm: (record) => (record.landHectares as number) / 100,
		},
	},
});
