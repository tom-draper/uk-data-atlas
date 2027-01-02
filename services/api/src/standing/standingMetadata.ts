export const standingMetadata = {
	operationId: "getStanding",
	"x-stability": "experimental",
	tags: ["Trend"],
	summary: "See where someone's pay or household wealth stands",
	description:
		"Compares a salary with UK employees and with people who pay income tax, and a household's total wealth with people in Great Britain. Add `age` to compare with people of a similar age too. Every comparison gives a `place` among 100 people and a `summary` sentence, and `sources` names who published the figures, for which period and about whom. These are national figures, so there is no answer for one area.",
	parameters: [
		{
			name: "pay",
			in: "query",
			schema: { type: "integer", minimum: 0, maximum: 1_000_000_000 },
			description:
				"One person's yearly pay before tax, in whole pounds. Give this, `wealth` or both.",
		},
		{
			name: "wealth",
			in: "query",
			schema: { type: "integer", minimum: 0, maximum: 1_000_000_000_000 },
			description:
				"A household's total wealth in whole pounds: property, pensions, savings and belongings, less debts. Use 0 if the debts are larger.",
		},
		{
			name: "age",
			in: "query",
			schema: { type: "integer", minimum: 18, maximum: 120 },
			description:
				"The person's age. Without it, only people of all ages are compared.",
		},
		{
			name: "employees",
			in: "query",
			schema: {
				type: "string",
				enum: ["fullTime", "all"],
				default: "fullTime",
			},
			description:
				"The employees pay is compared with. `all` counts part-time employees too.",
		},
	],
	"x-likely-refusal": {
		status: 400,
		when: "Neither pay nor wealth is given, a figure isn't whole pounds in plain digits, or the age is under 18.",
		"x-example-request": "/v1/standing?age=42",
	},
	responses: {
		"200": {
			description:
				"The person's place in each comparison, with the sources behind it.",
			content: {
				"application/json": {
					"x-example-request":
						"/v1/standing?age=42&pay=80000&wealth=400000",
					example: {
						apiVersion: "v1",
						atlasRelease: "sha256:example",
						data: {
							age: 42,
							pay: {
								amount: 80000,
								employees: "fullTime",
								amongEmployees: {
									ages: "all",
									place: {
										from: 80,
										to: 90,
										estimate: 89,
									},
									typicalPay: 40911,
									summary:
										"About 89 in 100 full-time employees are paid less.",
								},
								amongAge: {
									ages: "40-49",
									place: {
										from: 80,
										to: 90,
										estimate: 84,
									},
									typicalPay: 46280,
									summary:
										"About 84 in 100 full-time employees aged 40 to 49 are paid less.",
								},
								amongTaxpayers: {
									place: {
										from: 93,
										to: 94,
									},
									summary:
										"In the top 7% of income tax payers.",
								},
							},
							wealth: {
								amount: 400000,
								amongEveryone: {
									ages: "all",
									place: {
										from: 49,
										to: 64,
									},
									summary:
										"Between 49 and 64 in 100 people live in less wealthy households.",
								},
								amongAge: {
									ages: "35-44",
									place: {
										from: 58,
										to: 76,
									},
									summary:
										"Between 58 and 76 in 100 people aged 35 to 44 live in less wealthy households.",
								},
							},
							sources: {
								pay: {
									title: "Annual Survey of Hours and Earnings, Table 6.7a, 2026 provisional",
									publisher: "Office for National Statistics",
									period: "Year to April 2026",
									coverage: "United Kingdom",
									population:
										"Employees on adult rates who have been in the same job for more than a year",
									url: "https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/earningsandworkinghours/datasets/agegroupashetable6",
									licence: {
										name: "Open Government Licence v3.0",
										url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
									},
								},
								taxpayers: {
									title: "Percentile points for total income before tax, Table 3.1a",
									publisher: "HM Revenue and Customs",
									period: "Tax year 2023 to 2024",
									coverage: "United Kingdom",
									population: "People who pay income tax",
									url: "https://www.gov.uk/government/statistics/percentile-points-from-1-to-99-for-total-income-before-and-after-tax",
									licence: {
										name: "Open Government Licence v3.0",
										url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
									},
								},
								wealth: {
									title: "Total wealth, Wealth and Assets Survey, Table 2.11",
									publisher: "Office for National Statistics",
									period: "April 2020 to March 2022",
									coverage: "Great Britain",
									population:
										"People, by the total wealth of the household they live in",
									url: "https://www.ons.gov.uk/peoplepopulationandcommunity/personalandhouseholdfinances/incomeandwealth/datasets/totalwealthwealthingreatbritain",
									licence: {
										name: "Open Government Licence v3.0",
										url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
									},
								},
							},
							note: "`place` is how many people in 100 are below, between `from` and `to`. `estimate` is read between two published figures. Each source covers its own period and group of people.",
						},
						meta: {
							nextCursor: null,
						},
					},
				},
			},
		},
		"400": { $ref: "#/components/responses/InvalidQuery" },
	},
} as const;
