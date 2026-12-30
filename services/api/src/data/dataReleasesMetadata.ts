export const dataReleasesMetadata = {
	parameters: [
		{
			$ref: "#/components/parameters/Dimensions",
		},
		{
			$ref: "#/components/parameters/MeasureId",
		},
		{
			name: "on",
			in: "query",
			required: false,
			schema: {
				type: "string",
				examples: [
					"ward/2026-05-uk-bgc",
					"localAuthority/2026-05-uk-bgc",
				],
			},
			description:
				"One `geography/release` pair of a standard boundary release, as listed without it. Returns every area's value on that release in one period: the release's own published value (`method: native`) where it has one, otherwise the value converted onto it at build time (`exact` or `weighted`), each with its source, and the areas that cannot be filled in `gaps` with a reason.\n",
		},
		{
			name: "period",
			in: "query",
			required: false,
			schema: {
				type: "string",
			},
			description:
				"The period served with `on`, as listed in `periods`. Defaults to the latest period with a value, returned as `defaults`.\n",
		},
		{
			name: "datasetId",
			in: "query",
			required: false,
			schema: {
				type: "string",
			},
			description:
				"Reads one dataset where several publish the measure. Otherwise each release is read from the dataset holding the most values on it (in `period`, if given), named as `datasetId` on each release, and with `on` returned as `defaults`.\n",
		},
	],
	operationId: "getMeasureBoundaryReleases",
	"x-likely-refusal": {
		status: 422,
		when: "`on` names a boundary release that holds no converted series. The detail lists the releases that do.",
		"x-example-request":
			"/v1/data/population/releases?on=ward/1999-12-uk-bgc",
	},
	tags: ["Trend"],
	summary: "Read a measure on each standard boundary release",
	description:
		"Without `on`, lists every standard boundary release that holds converted series, and how the measure stands on each, from the dataset (`datasetId`) holding the most values on it: `native` where only its own published periods are held, `exact` where every converted period regrouped whole source areas, `estimated` where some split a source area by a weight, and `unavailable` where nothing is held. Each lists its native and converted periods, the rules, bases and source releases of its conversions with the least exact share and coverage, and why any source release was not converted onto it (`reasons`). `href` asks for the release's values.\n\nWith `on`, returns every area's value on that release in one period, so a map can be drawn on boundaries the measure was never published on. `periods` counts the native, exact, weighted and missing values of every period held. One area's whole series on a release is `/v1/data/{measure-id}/series?on=`.\n\nA measure with dimensions answers for the members its filters name, such as `?offence=burglary`, as `/series` does.\n",
	responses: {
		"200": {
			description:
				"The measure's state on each release, or one release's values in one period.",
			content: {
				"application/json": {
					schema: {
						$ref: "#/components/schemas/Envelope",
					},
					"x-example-request": "/v1/data/population/releases",
				},
			},
		},
		"400": {
			$ref: "#/components/responses/InvalidQuery",
		},
		"404": {
			$ref: "#/components/responses/NotFound",
		},
		"422": {
			description:
				"`on` names a release that holds no converted series, or the measure cannot be rebuilt on another release.",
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
