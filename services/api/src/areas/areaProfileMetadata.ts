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
		{
			name: "release",
			in: "query",
			required: false,
			schema: { type: "string" },
			description:
				"The boundary release postcodes or a shape are placed on. The release in force at the end of `codeYear` is used when omitted. Read only with `postcodes`, `polygon` or `circle`.",
		},
	],
	operationId: "profileCustomArea",
	"x-rate-limit-cost": 10,
	tags: ["Geography"],
	summary:
		"Profile a custom area made from codes, postcodes or a drawn shape",
	"x-likely-refusal": {
		status: 400,
		when: "The body gives no code or no measure.",
		"x-example-request":
			"/v1/areas:profile?geography=localAuthority&codeYear=2024",
	},
	description:
		"Combines up to 500 codes at one geography and boundary year into one custom area and returns up to 25 measures for it. The same rules as a named place's aggregate apply: counts are summed, rates and means are rebuilt from their published numerators and weights, and nothing is estimated, so every value is exact.\n\nEach measure is answered or refused on its own, so one refusal does not fail the request. A measure is refused with a `code` and `detail` when it cannot be combined, such as a median or a rank (`aggregation_not_supported`), when it has no source at the geography (`no_matching_source`), or when any code has no value (`partial_coverage`, with `codesWithoutValue`). Check codes with `/v1/areas:validate` first.\n\nUp to 100 `postcodes` can name areas too, alone or with `codes`. Each is placed by its ONS Postcode Directory centroid in one `geography` area of the boundaries in force at the end of `codeYear`, or of `release`, and that area's code joins the list. A postcode is placed by a single point, so the area holds its centroid but not necessarily every address. If any postcode cannot be placed in exactly one area the request is refused with a 422 listing each one in `rejected`, so a total never quietly leaves one out. The directory's attribution comes back in `postcodeSource`.\n\nOr draw the area as a GeoJSON `polygon` (up to 5,000 vertices) or a `circle` (`center` and `radiusM`, up to 20 km), instead of codes or postcodes. Each `geography` area whose label point, a point guaranteed to lie inside it, falls in the shape is included whole, and every other area is left out whole. Nothing is apportioned, so values stay exact, but the areas cover the shape only as closely as the geography allows: `area.shape` gives the shape's area beside the selected areas' so the fit can be judged. A shape whose bounding box meets more than 2,000 areas, or that selects more than 500, is refused, as is one that selects none.\n\nName a benchmark place in `compareTo` to set each answered measure against the same measure there for the same period, as `GET /v1/data/{measure}/value?place=` answers it. Each `comparison` gives the benchmark's value with its `via`, the `difference` and the `ratio`, which for a count is the area's share of the place's total. A benchmark that cannot be read is refused inside its comparison alone.\n",
	requestBody: {
		required: true,
		content: {
			"application/json": {
				schema: {
					type: "object",
					required: ["measures"],
					anyOf: [
						{ required: ["codes"] },
						{ required: ["postcodes"] },
						{ required: ["polygon"] },
						{ required: ["circle"] },
					],
					properties: {
						codes: {
							type: "array",
							minItems: 1,
							maxItems: 500,
							items: { type: "string" },
							description:
								"Area codes at `geography` and `codeYear`. Duplicates are removed and counted.",
						},
						postcodes: {
							type: "array",
							minItems: 1,
							maxItems: 100,
							items: { type: "string" },
							description:
								"Unit postcodes, each placed by its centroid in one `geography` area whose code joins `codes`.",
						},
						polygon: {
							type: "object",
							required: ["type", "coordinates"],
							properties: {
								type: {
									type: "string",
									enum: ["Polygon", "MultiPolygon"],
								},
								coordinates: { type: "array" },
							},
							description:
								"A GeoJSON Polygon or MultiPolygon in WGS 84 longitude and latitude, with closed rings and at most 5,000 vertices. Not combined with `codes`, `postcodes` or `circle`.",
						},
						circle: {
							type: "object",
							required: ["center", "radiusM"],
							properties: {
								center: {
									type: "array",
									minItems: 2,
									maxItems: 2,
									items: { type: "number" },
									description:
										"[longitude, latitude] in WGS 84.",
								},
								radiusM: {
									type: "number",
									exclusiveMinimum: 0,
									maximum: 20000,
								},
							},
							description:
								"A circle on the ground. Not combined with `codes`, `postcodes` or `polygon`.",
						},
						measures: {
							type: "array",
							minItems: 1,
							maxItems: 25,
							items: { type: "string" },
							description: "Measure ids or aliases to profile.",
						},
						compareTo: {
							type: "string",
							minLength: 1,
							maxLength: 200,
							description:
								"A place to set each measure against, read as the value route reads `place`: a code such as `E92000001`, a name or a location id such as `location/london`. Each answered measure gains a `comparison`.",
						},
					},
				},
				example: {
					codes: ["E09000033", "E09000007"],
					measures: ["population"],
					compareTo: "E92000001",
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
				"`geography` or `codeYear` is missing or malformed, the body gives no code, postcode, shape or measure, or too many, a shape is malformed or combined with codes or postcodes, or `compareTo` is not one place, and the detail says which.\n",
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
		"409": {
			description:
				"More than one boundary release could place the postcodes or shape; `choices` lists them to pin as `release`.",
			content: {
				"application/problem+json": {
					schema: {
						$ref: "#/components/schemas/Problem",
					},
				},
			},
		},
		"422": {
			description:
				"A postcode could not be placed in exactly one area (`postcodes_not_placed`), a shape meets or selects too many areas (`shape_too_large`) or selects none (`no_areas_selected`), or no boundary release was in force at the end of `codeYear`. `rejected` lists each unplaced postcode with its status and detail, and `areaCount` the areas a shape's bounding box meets or, past 500, selects.\n",
			content: {
				"application/problem+json": {
					schema: {
						anyOf: [
							{
								$ref: "#/components/schemas/PostcodesNotPlacedProblem",
							},
							{
								$ref: "#/components/schemas/ShapeTooLargeProblem",
							},
							{
								$ref: "#/components/schemas/NoAreasSelectedProblem",
							},
							{ $ref: "#/components/schemas/Problem" },
						],
					},
				},
			},
		},
		"503": {
			$ref: "#/components/responses/CatalogueUnavailable",
		},
	},
} as const;
