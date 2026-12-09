export const dataSeriesMetadata = {
	parameters: [
		{
			$ref: "#/components/parameters/Dimensions",
		},
		{
			$ref: "#/components/parameters/MeasureId",
		},
		{
			$ref: "#/components/parameters/Place",
		},
		{
			$ref: "#/components/parameters/PlaceSourceGeography",
		},
		{
			$ref: "#/components/parameters/OptionalSourceCodeYear",
		},
		{
			name: "to",
			in: "query",
			required: false,
			schema: {
				type: "string",
			},
			description:
				"One `geography/release` pair for a reviewed analysis frame. The source geography and boundary year select a particular partition; omit them to use the current one for `place`.\n",
		},
		{
			name: "on",
			in: "query",
			required: false,
			schema: {
				type: "string",
				examples: [
					"localAuthority/2026-05-uk-bgc",
					"ward/2026-05-uk-bgc",
				],
			},
			description:
				"One `geography/release` pair of a standard boundary release: `localAuthority/2026-05-uk-bgc`, `ward/2026-05-uk-bgc`, `constituency/2024-07-uk-bgc`, `lsoa/2021-12-ew-bgc-v5`, `countyAndUnitaryAuthority/2025-12-uk-bgc`, `itl3/2025-01-uk-bgc-v2`, `itl2/2025-01-uk-bgc` or `itl1/2025-01-uk-bgc`. Returns every period of the measure on that release for the area `place` names there: the release's own published values (`method: native`) where it has them, otherwise the values converted onto it at build time (`exact` where whole source areas were regrouped, `weighted` where some were split by a weight). Each converted value names its source release, rule, basis and crosswalks. A `weighted` value split on a backtested basis carries `bounds` (`lower`, `upper`): the range the conversion error model measured for that split, not a confidence interval. `exact` values and the release's own values carry none, though a native value keeps any `confidenceInterval` its publisher gives. `summary` gives the periods covered, the share converted and warnings. A value that cannot be combined, such as a median, is carried only where the area is unchanged. Periods that cannot be converted, such as a median for an area whose boundary changed or a release with no crosswalk, are listed in `gaps` with a reason. Where the measure is a total or a qualified value the atlas ranks, `changes` gives the change between adjacent periods and from the first period to the latest with the area held on that release's boundaries, from the atlas's default value in each period: the change, the percentage change, the accuracy of each end, the change as published for the same area code where it is published at both ends and the difference between the two (`boundaryEffect`), how much of the area's residents and land moved, whether the source dataset or period kind changes, and the publisher's method breaks it crosses. Ranks, deciles and measures that are already a change are not compared. Every area's value on a release, and how the measure stands on each release, is `/v1/data/{measure-id}/releases`. Not with `to`.\n",
		},
		{
			name: "datasetId",
			in: "query",
			required: false,
			schema: {
				type: "string",
			},
			description:
				"Narrows the partition to one dataset where a measure has several on the same geography and vintage.\n",
		},
	],
	operationId: "getSourceExactMeasureSeries",
	"x-refused-query-parameters": ["release", "conversion", "aggregate"],
	tags: ["Trend"],
	summary:
		"Retrieve a source-exact, reviewed derived or one-release time series",
	"x-likely-refusal": {
		status: 409,
		code: "ambiguous_place",
		when: "The name means more than one area the measure is published for. Each choice carries the request that asks about it alone.",
		"x-example-request": "/v1/data/population/series?place=Newport",
	},
	description:
		"A measure with dimensions answers for the members its filters name, such as `?offence=burglary`; a dimension left out takes its total where one is published, and several members or `*` answer one `breakdown` entry per series, as `/value` does.\n\nReturns all published observations for one area code within one source geography and code vintage. `place` accepts an area name, code or reference. With no source partition, the current published partition for that place is selected and returned as `defaults`. Without `to`, the result is source-exact: it does not select a boundary release, convert values or aggregate them. With `to`, the result is available only where the exact source partition has a reviewed conversion; every returned value is then labelled `derived` on that named frame. Supply `datasetId` when a measure has more than one source for the requested geography and boundary year.\n\nWith `on`, the series is rebuilt on one standard boundary release instead, so a measure published on several boundary vintages reads as one consistent series; see the `on` parameter. Where several datasets publish the measure, the one with the most values is served unless `datasetId` names one, and the choice is returned as `defaults`.\n",
	responses: {
		"200": {
			description:
				"Source-exact or reviewed derived observations in ascending source period order.",
			content: {
				"application/json": {
					schema: {
						$ref: "#/components/schemas/Envelope",
					},
					"x-example-request":
						"/v1/data/population/series?place=E08000025&geography=localAuthority&codeYear=2023",
					example: {
						apiVersion: "v1",
						atlasRelease:
							"sha256:5c4aa4529cbfbd5e4c844c55cddba1ef04a7bf76f3eaa085a357fff401af6d0c",
						data: {
							measure: {
								id: "population",
								label: "Population estimate",
								valueKind: "count",
								unit: "people",
								aggregation: {
									kind: "extensive",
									operation: "sum",
									available: true,
								},
								sources: [
									{
										datasetId: "population",
										periods: ["2022"],
										sourceGeography: {
											type: "ward",
											codeYear: 2023,
										},
										coverage: {
											kind: "partial",
											countries: ["GB-ENG"],
											recordCount: 7608,
											note: "Published source records are available for England and Wales only; this endpoint does not infer Scottish or Northern Irish values.",
										},
									},
								],
								availability: {
									sourceExact: true,
									conversion: false,
									aggregation: true,
								},
								links: {
									data: "/v1/data/population",
								},
							},
							source: {
								datasetId: "population-uk",
								periods: ["2011"],
								sourceGeography: {
									type: "localAuthority",
									codeYear: 2023,
								},
								coverage: {
									kind: "source-reported",
									countries: ["GB-ENG"],
									recordCount: 361,
									note: "Published source records cover all four UK nations for every available period. Historic values remain keyed to the source's 2023 local-authority code vintage.",
								},
							},
							areaCode: "E08000025",
							sourceGeography: {
								type: "localAuthority",
								codeYear: 2023,
							},
							provenance: {
								atlasRelease: {
									id: "sha256:5c4aa4529cbfbd5e4c844c55cddba1ef04a7bf76f3eaa085a357fff401af6d0c",
									href: "/v1/atlas-release",
								},
								measure: {
									id: "population",
									href: "/v1/measures/population",
								},
								geography: {
									source: {
										type: "localAuthority",
										codeYear: 2023,
									},
									match: {
										status: "no-boundary-release-selected",
										note: "The published observations declare a geography type and code vintage, but not a boundary release.",
									},
								},
								transformation: {
									status: "not-applied",
									note: "Values are served source-exact; no geographic conversion or aggregation was applied.",
								},
								source: {
									dataset: {
										id: "population-uk",
										href: "/v1/datasets/population-uk",
									},
									observations: {
										artifact:
											"population-local-authority-observations",
										contentHash:
											"sha256:1bf9e38cc9c37b37492b4a3cdc6b28c28ddeb5c2adc81e838ef947d78a0c0a9b",
										periods: ["2011"],
									},
								},
							},
							series: [
								{
									period: "2011",
									areaCode: "E08000025",
									value: 1074283,
									status: "observed",
								},
							],
						},
						meta: {
							nextCursor: null,
						},
					},
				},
			},
		},
		"400": {
			$ref: "#/components/responses/InvalidQuery",
		},
		"404": {
			$ref: "#/components/responses/NotFound",
		},
		"409": {
			$ref: "#/components/responses/AmbiguousArea",
		},
		"422": {
			description:
				"The requested conversion, aggregation or geometry release is not supported, `on` names a release that is not a standard one, or the measure cannot be rebuilt on another release.",
			content: {
				"application/problem+json": {
					schema: {
						$ref: "#/components/schemas/Problem",
					},
				},
			},
		},
		"503": {
			$ref: "#/components/responses/CatalogueUnavailable",
		},
	},
} as const;
