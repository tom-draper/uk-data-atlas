import { parseNullableNum } from "../../../helpers/parseNumber.ts";
import type { IndicatorDataset } from "../../../types/indicator.ts";
import { defineDataset } from "../../../declaration/dataset.ts";
import { measure } from "../../../declaration/measures.ts";
import { periods } from "../../../declaration/statistics.ts";
import { yearParts } from "../../../declaration/yearParts.ts";
import { averageIndicator } from "../../../data/new-datasets/aggregate.ts";

export const adultSocialCareActivity = defineDataset<
	IndicatorDataset<"adult-social-care-activity">
>({
	id: "adult-social-care-activity",
	topic: "social-care",
	boundary: { type: "countyAndUnitaryAuthority", year: 2025 },
	coverageCountries: ["GB-ENG"],
	guide: {
		title: "Adult social care activity in England",
		about: "How many adults receive long-term social care support from their council in England, such as care at home or in a care home, split between working-age adults and people aged 65 and over.",
		summary: "Adult social care activity reported by English councils.",
	},
	mapName: "Adult Social Care Support",
	source: {
		name: "Adult social care activity in England",
		publisher: "Department of Health and Social Care",
		sourceUrl:
			"https://www.gov.uk/government/statistics/adult-social-care-activity-report-england-2024-to-2025",
		year: "2024-25",
		licence: "Open Government Licence v3.0",
		licenceUrl:
			"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
		attribution:
			"Department of Health and Social Care. Contains public sector information licensed under the Open Government Licence v3.0.",
		description:
			"Clients receiving long-term support during the year, across ages 18 to 64 and 65 and over.",
		cadence: "annual",
		notes: [
			"Clients receiving long-term support during the year, across both published age bands.",
		],
	},
	ingestion: {
		minimumDataRecords: 100,
		expectedBoundaryYears: [2025],
	},
	statistics: {
		payload: {
			parts: yearParts(
				"adult-social-care-activity",
				"countyAndUnitaryAuthority",
				2025,
				{ coverageCountries: ["GB-ENG"] },
				["2025"],
			),
			code: "code",
		},
		name: "name",
		period: () => periods.financialYear(2024),
		measures: [
			measure(
				"long-term-support-clients",
				"Clients receiving long-term support",
				"clients",
				"count",
				"sum",
				"Adult social care clients receiving long-term support during the year.",
			),
		],
		fields: [{ path: "value", measure: "long-term-support-clients" }],
		direct: {
			only: true,
			read: async (reader) =>
				(
					await import("../../../data/new-datasets/directIndicator.ts")
				).directIndicator(reader, {
					accept: (
						await import("../../../data/new-datasets/authorityCode.ts")
					).mapUpperTierAuthorityCode,
					id: "adult-social-care-activity",
					file: "asc-activity-report-england-2024-to-2025-data-tables-updated-june-2026.ods",
					table: "Table_2",
					columns: 20,
					key: "2025",
					measure: "long-term-support-clients",
					read: (rows) => {
						return rows.slice(4).map((row) => {
							const a = parseNullableNum(row[9]);
							const b = parseNullableNum(row[10]);
							return {
								code: row[0]?.trim() ?? "",
								name: row[2]?.trim() ?? "",
								value: a === null || b === null ? null : a + b,
							};
						});
					},
				}),
		},
	},
	catalogue: {
		kind: "indicators",
		period: "2024-25",
		coverageNote:
			"Values are source-reported for the authorities included in the publisher's release.",
		indicators: [
			{
				id: "adult-social-care-activity",
				label: "Clients receiving long-term support",
				field: "value",
				valueKind: "count",
				unit: "clients",
				aggregation: "sum",
				notes: [],
				measure: "long-term-support-clients",
			},
		],
	},
	display: {
		label: "Long-term Support [2025]",
		year: 2025,
		card: {
			heading: "Long-term support clients",
			source: "Source and methodology are available in the data catalogue.",
			hoverRecord: true,
		},
		measures: [
			{
				id: "value",
				label: "Clients",
				field: "value",
				colorRange: { min: 0, max: 20000 },
				legend: {
					min: 0,
					max: 50000,
					format: { kind: "count", locale: "en-GB" },
				},
				card: { unit: "clients", maximum: 50000 },
			},
		],
		aggregation: { scope: "any", aggregate: averageIndicator },
	},
});
