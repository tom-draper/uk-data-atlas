/**
 * Plain explanations of the `code` a refusal carries, keyed by the values the
 * spec's `Problem` schema lists. The docs tests keep the two in step.
 */
export interface ErrorCodeContent {
	status: number;
	meaning: string;
	fix: string;
}

export const ERROR_CODES: Record<string, ErrorCodeContent> = {
	place_not_served: {
		status: 422,
		meaning:
			"The place matched, but this measure cannot answer any of its meanings.",
		fix: "Read each candidate's reason, then choose a measure or a place it covers.",
	},
	unsupported_geography: {
		status: 404,
		meaning:
			"That geography isn't available, or its areas aren't compiled.",
		fix: "Check the spelling against [List boundaries](/docs/v1/reference/geography/list-boundaries).",
	},
	unknown_release: {
		status: 404,
		meaning:
			"The geography exists, but has no boundary release with that id.",
		fix: "The response's `availableReleases` lists the ones it has. A release id names its coverage and product as well as its date, such as `2024-12-uk-bgc`; `latest` picks the newest.",
	},
	area_not_in_release: {
		status: 404,
		meaning:
			"The boundary release you named doesn't contain that area code.",
		fix: "The response's `presentIn` lists the releases that do hold the code.",
	},
	aggregation_not_supported: {
		status: 422,
		meaning:
			"This measure can't be combined that way, like adding up medians or ranks.",
		fix: "Check the measure's `aggregation` with [Get a measure](/docs/v1/reference/data-catalogue/measure), and use individual observations instead.",
	},
	conversion_not_available: {
		status: 422,
		meaning:
			"The crosswalk can't convert this data without dropping, splitting or guessing values.",
		fix: "Try another crosswalk from [List crosswalks](/docs/v1/reference/geography/list-crosswalks), or keep the data on its original areas.",
	},
	partial_coverage: {
		status: 422,
		meaning:
			"Some areas a total needs are missing, so no total is given rather than a quietly incomplete one.",
		fix: "See where the measure is published with [Build evidence](/docs/v1/reference/governance/evidence-document), then choose a period or group of areas it fully covers.",
	},
	ambiguous_place: {
		status: 409,
		meaning: "The name matches several places that have different answers.",
		fix: "Pick one of the `choices` in the response and pass its `place` reference.",
	},
	incompatible_geometry: {
		status: 422,
		meaning:
			"Not every area code in the data appears in the boundary release you chose.",
		fix: "Find a release that fits with [Build evidence](/docs/v1/reference/governance/evidence-document).",
	},
	invalid_format: {
		status: 400,
		meaning: "This endpoint doesn't offer the `format` you asked for.",
		fix: "Use one of the formats listed for the endpoint's `format` parameter.",
	},
	invalid_cursor: {
		status: 400,
		meaning:
			"The `cursor` is invalid or belongs to a different query or Atlas release.",
		fix: "Start again from the first page without a cursor.",
	},
	unknown_query_parameter: {
		status: 400,
		meaning: "This operation doesn't declare the query parameter you sent.",
		fix: "Remove the parameter or replace it with the response's optional `suggestion`.",
	},
	unknown_filter_value: {
		status: 400,
		meaning:
			"A `theme`, `topic` or `module` filter named something that isn't one.",
		fix: "The response's `parameter` names the filter and `members` lists the values it accepts. `GET /v1/themes` and `GET /v1/modules` list them too.",
	},
	no_release_for_date: {
		status: 404,
		meaning: "No boundary release covers that date (or that country).",
		fix: "The `absence` field says why. Try a later date or drop `country`.",
	},
	ambiguous_release: {
		status: 409,
		meaning:
			"Several releases from the same month could fit, and they differ in more than coverage.",
		fix: "Pick one of the `choices` in the response and use its release id.",
	},
	unknown_dimension: {
		status: 400,
		meaning:
			"A dimension filter names a dimension the measure does not have.",
		fix: "Use one of the dimensions the response lists in `dimensions`, or drop the filter.",
	},
	unknown_dimension_member: {
		status: 400,
		meaning:
			"A dimension filter names a member the measure is not published for.",
		fix: "Use one of the codes the response lists in `members`, or `*` for all of them.",
	},
	no_matching_series: {
		status: 404,
		meaning:
			"The measure is not published for that combination of members or dataset.",
		fix: "Pick one of the `choices` in the response; each is a request for a series the measure has.",
	},
	ambiguous_dimension: {
		status: 409,
		meaning:
			"The request leaves several series of the measure and this operation answers one.",
		fix: "Pick one of the `choices`, or ask `/value` or `/series`, which answer several members at once.",
	},
	postcodes_not_placed: {
		status: 422,
		meaning:
			"A postcode in a custom area couldn't be placed in exactly one area of the geography, so no profile was calculated.",
		fix: "Read each entry in `rejected`: correct or drop a postcode that isn't found or has no grid reference, then send the rest again.",
	},
	shape_too_large: {
		status: 422,
		meaning:
			"The drawn shape meets or selects more areas than one custom area can hold; `areaCount` says how many.",
		fix: "Draw a smaller shape, or choose a coarser `geography` so fewer, larger areas cover it.",
	},
	no_areas_selected: {
		status: 422,
		meaning:
			"No area of the geography has its label point inside the drawn shape.",
		fix: "Draw a larger shape, or choose a finer `geography` whose areas are small enough to fall inside it.",
	},
};
