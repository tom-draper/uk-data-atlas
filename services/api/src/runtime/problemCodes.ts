import type { RequestBody } from "./routing.ts";

/**
 * Every stable `code` a problem response can carry. A client branches on
 * `code` rather than on prose, so each one is declared here with the statuses
 * it comes with, the extension members it always carries, the alternatives it
 * may offer, and a request that produces it against the compiled catalogues:
 * a GET of `example`, or a POST of `body` to it.
 * The OpenAPI document gives each a schema, and a contract test sends each
 * example and checks the response against this entry.
 */
export type ProblemCodeDefinition = {
	statuses: readonly number[];
	/** Extension members present on every problem with this code. */
	members: readonly string[];
	/** Extension members that point the caller to what it can ask instead. */
	alternatives: readonly string[];
	meaning: string;
	example: string;
	/** A JSON request body; with one, the example is a POST to `example`. */
	body?: string;
};

/** The method, URL and body that send a code's example request. */
export const problemExampleRequest = (
	definition: ProblemCodeDefinition,
): [method: string, url: string, body?: RequestBody] =>
	definition.body === undefined
		? ["GET", definition.example]
		: [
				"POST",
				definition.example,
				{ contentType: "application/json", text: definition.body },
			];

export const PROBLEM_CODES = {
	place_not_served: {
		statuses: [422],
		members: ["candidates"],
		alternatives: ["candidates"],
		meaning:
			"The place matched, but no published source can answer the requested measure for it.",
		example: "/v1/data/house-price-median/value?place=North%20West",
	},
	unsupported_geography: {
		statuses: [404],
		members: ["absence"],
		alternatives: ["links", "availableReleases"],
		meaning:
			"The geography is not published, or the release's area identities are not compiled.",
		example: "/v1/areas/nowhere/2024-12-uk-bgc/E05000932",
	},
	unknown_release: {
		statuses: [404],
		members: ["absence", "availableReleases"],
		alternatives: ["availableReleases"],
		meaning:
			"The geography is published but no release of it has that id; `availableReleases` lists those that do exist.",
		example: "/v1/areas/ward/1999-12-uk-bgc/E05000932",
	},
	area_not_in_release: {
		statuses: [404],
		members: ["absence", "presentIn"],
		alternatives: ["presentIn"],
		meaning:
			"The release is published and compiled but does not hold the code; `presentIn` lists releases that do.",
		example: "/v1/areas/ward/2016-12-gb-bgc/E05013830",
	},
	aggregation_not_supported: {
		statuses: [422],
		members: [],
		alternatives: [],
		meaning:
			"The measure's values do not add over areas, or its weights cannot be used.",
		example:
			"/v1/data/house-price-median/value?period=2022&geography=ward&codeYear=2020&place=E92000001",
	},
	conversion_not_available: {
		statuses: [422],
		members: [],
		alternatives: [],
		meaning:
			"The named crosswalk or source release cannot carry the partition without dropping, splitting or assuming values.",
		example:
			"/v1/data/population/convert?period=2022&geography=ward&codeYear=2023&crosswalk=constituency-2010-to-2024-official-lookup-v2",
	},
	partial_coverage: {
		statuses: [422],
		members: [],
		alternatives: [],
		meaning:
			"A named location or a weight partition leaves out areas the sum would need, so no partial sum is served.",
		example:
			"/v1/data/total-jobs/value?period=2024&geography=localAuthority&codeYear=2023&place=location/belfast",
	},
	ambiguous_place: {
		statuses: [409],
		members: ["choices"],
		alternatives: ["choices"],
		meaning:
			"The place name means more than one place, and the measure answers them differently; `choices` carries each answer and the request that asks about it alone.",
		example: "/v1/data/population/series?place=Newport",
	},
	incompatible_geometry: {
		statuses: [422],
		members: [],
		alternatives: [],
		meaning:
			"The requested boundary release does not hold every source area code of the partition, so no geometry join is offered.",
		example:
			"/v1/data/population?period=2022&geography=ward&codeYear=2023&release=2016-12-gb-bgc",
	},
	invalid_format: {
		statuses: [400],
		members: [],
		alternatives: [],
		meaning: "The `format` asked for is not one this route serves.",
		example:
			"/v1/data/population?period=2022&geography=ward&codeYear=2023&format=xml",
	},
	invalid_cursor: {
		statuses: [400],
		members: [],
		alternatives: [],
		meaning:
			"The cursor is not one this API issued, or does not belong to the query it was sent with.",
		example: "/v1/areas?cursor=not-a-cursor",
	},
	unknown_query_parameter: {
		statuses: [400],
		members: ["parameter"],
		alternatives: ["suggestion"],
		meaning:
			"The request names a query parameter that this operation does not declare. The optional suggestion is the closest declared parameter.",
		example: "/v1/areas?geogaphy=ward",
	},
	no_release_for_date: {
		statuses: [404],
		members: ["absence"],
		alternatives: ["earliest", "undated"],
		meaning:
			"No release of the geography was in force on the date; `earliest` names the first there is.",
		example: "/v1/boundary-releases:resolve?geography=ward&date=1990-01-01",
	},
	ambiguous_release: {
		statuses: [409],
		members: ["choices"],
		alternatives: ["choices"],
		meaning:
			"More than one release of the geography is dated that month and they differ in more than coverage; `choices` lists them.",
		example:
			"/v1/boundary-releases:resolve?geography=ward&date=2019-12-15&country=GB-ENG",
	},
	unknown_dimension: {
		statuses: [400],
		members: ["dimensions"],
		alternatives: ["dimensions"],
		meaning:
			"A dimension filter names a dimension the measure does not have; `dimensions` lists the ones it has.",
		example: "/v1/data/recorded-crimes/value?place=Leeds&party=lab",
	},
	unknown_dimension_member: {
		statuses: [400],
		members: ["dimension", "members"],
		alternatives: ["members"],
		meaning:
			"A dimension filter names a member the measure does not publish; `members` lists the ones it does.",
		example: "/v1/data/recorded-crimes/value?place=Leeds&offence=arson",
	},
	unknown_filter_value: {
		statuses: [400],
		members: ["parameter", "members"],
		alternatives: ["members"],
		meaning:
			"A `theme`, `topic` or `module` filter names a value the registry does not hold; `parameter` is the filter and `members` lists the values it accepts.",
		example: "/v1/datasets?theme=nonsense",
	},
	no_matching_series: {
		statuses: [404],
		members: ["choices"],
		alternatives: ["choices"],
		meaning:
			"The measure publishes no series for that combination of members; `choices` lists a request for each series it has.",
		example:
			"/v1/data/party-vote-share/value?place=Holborn&party=lab&datasetId=local-election",
	},
	ambiguous_dimension: {
		statuses: [409],
		members: ["choices"],
		alternatives: ["choices"],
		meaning:
			"The request leaves the measure several series and the operation answers one, or the series are not parts of one breakdown; `choices` lists a request for each.",
		example: "/v1/data/party-votes?party=lab",
	},
	postcodes_not_placed: {
		statuses: [422],
		members: ["rejectedCount", "rejected"],
		alternatives: [],
		meaning:
			"A postcode in a custom area could not be placed in exactly one area of the geography; `rejected` lists each, with its status and detail.",
		example: "/v1/areas:profile?geography=localAuthority&codeYear=2024",
		body: '{"postcodes":["SW1A 9ZZ"],"measures":["population"]}',
	},
	shape_too_large: {
		statuses: [422],
		members: ["areaCount"],
		alternatives: [],
		meaning:
			"A drawn shape meets or selects more areas than one custom area takes; `areaCount` is how many. A smaller shape or a coarser geography fits.",
		example: "/v1/areas:profile?geography=ward&codeYear=2024",
		body: '{"circle":{"center":[-0.1276,51.5072],"radiusM":20000},"measures":["population"]}',
	},
	no_areas_selected: {
		statuses: [422],
		members: ["areaCount"],
		alternatives: [],
		meaning:
			"No area of the geography has its label point inside a drawn shape; `areaCount` is how many the shape's bounding box met. A larger shape or a finer geography fits.",
		example: "/v1/areas:profile?geography=localAuthority&codeYear=2024",
		body: '{"circle":{"center":[-0.1276,51.5072],"radiusM":10},"measures":["population"]}',
	},
} as const satisfies Record<string, ProblemCodeDefinition>;

export type ProblemCode = keyof typeof PROBLEM_CODES;
