export const areaProfileMetadata = {
	parameters: [
		{
			name: "geography",
			in: "query",
			required: true,
			schema: { type: "string" },
			description:
				"The geography every code belongs to, such as `lsoa` or `ward`.",
		},
		{
			name: "codeYear",
			in: "query",
			required: true,
			schema: { type: "integer", minimum: 1000, maximum: 9999 },
			description: "The boundary year the codes are drawn from.",
		},
		{
			name: "period",
			in: "query",
			required: false,
			schema: { type: "string" },
			description:
				"The period to profile. Each measure's latest period is used when omitted.",
		},
	],
	operationId: "profileCustomArea",
	"x-rate-limit-cost": 10,
	tags: ["Geography"],
	summary: "Profile a custom area made from a list of codes",
	"x-likely-refusal": {
		status: 400,
		when: "The body gives no code or no measure.",
		"x-example-request":
			"/v1/areas:profile?geography=localAuthority&codeYear=2024",
	},
	description:
		"Combines up to 500 codes at one geography and boundary year into one custom area and returns up to 25 measures for it. The same rules as a named place's aggregate apply: counts are summed, rates and means are rebuilt from their published numerators and weights, and nothing is estimated, so every value is exact.\n\nEach measure is answered or refused on its own, so one refusal does not fail the request. A measure is refused with a `code` and `detail` when it cannot be combined, such as a median or a rank (`aggregation_not_supported`), when it has no source at the geography (`no_matching_source`), or when any code has no value (`partial_coverage`, with `codesWithoutValue`). Check codes with `/v1/areas:validate` first.\n",
	requestBody: {
		required: true,
		content: {
			"application/json": {
				schema: {
					type: "object",
					required: ["codes", "measures"],
					properties: {
						codes: {
							type: "array",
							minItems: 1,
							maxItems: 500,
							items: { type: "string" },
							description:
								"Area codes at `geography` and `codeYear`. Duplicates are removed and counted.",
						},
						measures: {
							type: "array",
							minItems: 1,
							maxItems: 25,
							items: { type: "string" },
							description: "Measure ids or aliases to profile.",
						},
					},
				},
				example: {
					codes: ["E09000033", "E09000007"],
					measures: ["population"],
				},
			},
		},
	},
	responses: {
		"200": {
			description:
				"Every measure for the combined area, each answered or refused.",
			content: {
				"application/json": {
					schema: {
						$ref: "#/components/schemas/AreaProfileEnvelope",
					},
				},
			},
		},
		"400": {
			description:
				"`geography` or `codeYear` is missing or malformed, or the body gives no code or measure, or too many, and the detail says which.\n",
			content: {
				"application/problem+json": {
					schema: {
						$ref: "#/components/schemas/Problem",
					},
				},
			},
		},
		"405": {
			description: "The method is not POST.",
			content: {
				"application/problem+json": {
					schema: {
						$ref: "#/components/schemas/Problem",
					},
				},
			},
		},
		"415": {
			description: "The body is not JSON.",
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
