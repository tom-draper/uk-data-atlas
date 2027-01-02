/**
 * Changes to the API that a client might notice, newest first. Add an entry
 * whenever `pnpm contract:surface` locks a change to the v1 surface, with the
 * fingerprint it prints, and say plainly whether existing requests break.
 * tests/docs/changelog.test.ts fails while the locked surface has no entry.
 */

export interface ChangelogEntry {
	/** YYYY-MM-DD, the day the change was deployed. */
	date: string;
	title: string;
	/** Markdown, one item per change. */
	changes: string[];
	/** True when a request that worked before may now fail or answer differently. */
	breaking?: boolean;
	/**
	 * The fingerprint `pnpm contract:surface` prints for the surface this
	 * entry locked. Leave it off an entry that didn't change the surface.
	 */
	surface?: string;
	/**
	 * The `atlas-release` id (`sha256:` and 64 hex digits) of the first build
	 * that carried this change, as `GET /v1/atlas-release` and the
	 * `atlas-release` response header give it. Copy it from the deployed
	 * build, and leave it off an entry whose build is unknown.
	 */
	release?: string;
}

export const CHANGELOG: ChangelogEntry[] = [
	{
		date: "2027-01-02",
		title: "Compare pay and wealth",
		changes: [
			"New `GET /v1/standing`: give a salary, a household's wealth or both, and get where they stand in the country. Add `age` to compare with people of a similar age. It is marked `x-stability: experimental`.",
		],
		surface: "2bfc134817c5",
	},
	{
		date: "2027-01-01",
		title: "Residential property sales by ward",
		changes: [
			"New measure `house-price-sales`: the number of homes sold in each ward of England and Wales, for every year from 1995 to 2022. It adds up over areas.",
			"`house-price-mean` now gives its `aggregation` as a weighted mean, with those sales as the weight, where it said the weight was not published. The API still does not combine it over areas.",
		],
	},
	{
		date: "2026-12-30",
		title: "Boundary releases read from the fullest dataset",
		changes: [
			"`GET /v1/data/{measure}/releases` without `datasetId` now reads the dataset holding the most values on the release, in `period` if you give one. It used to pick the one with the most periods, so population on today's councils came from a Scotland-only dataset and left 329 of 361 councils empty. The dataset chosen is still returned in `defaults`. Pass `datasetId` to keep reading a particular one.",
		],
		breaking: true,
	},
	{
		date: "2026-12-30",
		title: "Profile benchmarks read the area's own breakdown",
		changes: [
			"`POST /v1/areas:profile` with `compareTo` returned a 500 when a measure with several breakdowns, such as `usual-residents`, was broken down differently for the benchmark. The benchmark is now read for the same members and dataset as the area, and refused inside its `comparison` where it has no such figure.",
			"The `choices` on a `no_matching_series` refusal leave out any filter the choice doesn't have. Keeping it led to the same refusal.",
			"The descriptions no longer say a retired measure id's 404 names its replacement. It has been a plain 404 since 2026-11-03.",
		],
	},
	{
		date: "2026-12-30",
		title: "A code on refused postcode questions",
		changes: [
			"`GET /v1/data/{measure}/value` for a postcode no published area answers for now carries `code: place_not_served`, as the same refusal for a place name already did. The status and `candidates` are unchanged.",
		],
	},
	{
		date: "2026-12-24",
		title: "Release comparisons weighted from postcodes",
		changes: [
			"`GET /v1/boundary-releases:compare` answers for every pair of releases joined by a crosswalk weighted from postcodes, which returned a 500 before. Their `weighting` has no `blocks`, so read `publishedRelationships[].weighting.blocks` as optional.",
			"`GET /v1/locations/{locationId}/comparison` refuses a `from` or `to` that carries more than a date with a 400, and `bbox` on area intersections refuses an empty part instead of reading it as 0.",
		],
		surface: "7df56dec8772",
	},
	{
		date: "2026-12-19",
		title: "One postcode area crosswalk per pair, on every basis",
		changes: [
			"Each postcode district or sector pair now has one crosswalk, without a `-by-<basis>` suffix, in place of one per basis. Its `weighting.bases` lists `postcodes` and `population`; each source carries its estimated residents, and each target its `weight`, `overlap`, `sourceShare` and `targetShare` on every basis under `bases`. `GET /v1/crosswalks` lists the merged ids.",
			"`GET /v1/crosswalks/{crosswalkId}` and `/records` take an optional `basis` (`postcodes` or `population`) that serves one basis in the shape the per-basis crosswalks had. The old ids ending `-by-postcodes` and `-by-population` still answer with that shape, so no existing request breaks. `basis` on another method, or one that disagrees with an old id, is a 400.",
			"`GET /v1/data/{measure}` documents the optional `datasetId` it already accepted.",
		],
		surface: "d312c3a29cb9",
	},
	{
		date: "2026-12-14",
		title: "Local elections 2016 to 2019 from Democracy Club",
		breaking: true,
		changes: [
			"The 2016 to 2019 local election results now come from Democracy Club under CC BY 4.0, in place of CC BY-SA 3.0 material. No local election is share-alike, so the `politics-sharealike` add-on module is removed and `politics` holds every row of `local-election`. `module=politics-sharealike` is no longer accepted, and `politics` lists no `addOns`.",
			"Notional results ship from one openly licensed model per kind. The share-alike notional models and their series are removed. The open models keep their ids, and now also draw on the 2016 to 2019 local results, so their estimates change. Scottish council results are no longer an input, which widens the error for Scottish seats. Seat and ward bounds for `notional-open` narrow from 0.38 to 0.31 times the votes at risk, refitted on the 2024 benchmark.",
		],
	},
	{
		date: "2026-12-11",
		title: "Benchmarks in custom area profiles",
		changes: [
			"`POST /v1/areas:profile` takes an optional `compareTo` place, such as `E92000001` or `location/london`. Each answered measure gains a `comparison` with the place's value for the same period, as `GET /v1/data/{measure}/value?place=` answers it at `via`, the `difference` and the `ratio`. A benchmark that cannot be read is refused inside its own comparison. A request without `compareTo` is unchanged.",
		],
		surface: "e58d587773b5",
	},
	{
		date: "2026-12-11",
		title: "Problem codes for custom area profiles",
		changes: [
			"A refused `POST /v1/areas:profile` now carries a `code` a client can branch on: `postcodes_not_placed` when a postcode cannot be placed in one area, `shape_too_large` when a drawn shape meets or selects too many areas, and `no_areas_selected` when it selects none. Each has a typed schema in the OpenAPI document. Statuses, titles and the other members are unchanged, so no existing request breaks.",
		],
		surface: "95188aace425",
	},
	{
		date: "2026-12-10",
		title: "Drawn shapes in custom area profiles",
		changes: [
			"`POST /v1/areas:profile` takes a GeoJSON `polygon` or a `circle` (`center` and `radiusM`, up to 20 km) in place of `codes` or `postcodes`. Each area whose label point falls inside the shape is included whole, so values stay exact, and `area.shape` reports the shape's area beside the selected areas'. A shape whose bounding box meets more than 2,000 areas, or that selects none, is refused with a 422. `release` now also pins the boundaries a shape is drawn on. No existing request changes.",
		],
		surface: "d645afe1b701",
	},
	{
		date: "2026-12-10",
		title: "Postcodes in custom area profiles",
		changes: [
			"`POST /v1/areas:profile` takes up to 100 `postcodes`, alone or with `codes`. Each is placed by its directory centroid in one area of the boundaries in force at the end of `codeYear`, or of a pinned `release`, and the response lists where each went. If any postcode cannot be placed in exactly one area the request is refused with a 422 listing them, so a total never leaves one out. `codes` is no longer required when `postcodes` is given. No existing request changes.",
		],
		surface: "cc89d365f271",
	},
	{
		date: "2026-12-10",
		title: "Profiles for custom areas",
		changes: [
			"`POST /v1/areas:profile` combines up to 500 codes at one geography and boundary year into one area and returns up to 25 measures for it. Counts are summed and rates rebuilt from their published weights, so every value is exact. A measure that cannot be combined, has no source at that geography, or lacks a value for any code is refused with its reason while the others are answered. No existing request changes.",
		],
		surface: "e511626538de",
	},
	{
		date: "2026-12-09",
		title: "A boundary year for similar areas",
		changes: [
			"`GET /v1/areas/{geography}/{code}/similar` takes `codeYear` to read every selected measure on one boundary year. Without it each measure is read on its default partition, as before. When those defaults disagree, the refusal now names each measure's year and points to `codeYear`.",
		],
		surface: "461aed8b80ef",
	},
	{
		date: "2026-12-09",
		title: "Experimental operations",
		changes: [
			"An operation marked `x-stability: experimental` is outside the v1 promise: it may change or be withdrawn in any release, without deprecation. Its reference page says so. Every other operation stays stable, and a stable operation will never be made experimental after launch.",
			"`GET /v1/areas/{geography}/{code}/similar` and the terrain operations (`GET /v1/terrain`, `GET /v1/terrain/{terrain-id}`, `GET /v1/terrain/elevation/point`) are now experimental. Their requests and responses are unchanged.",
		],
		surface: "c034b0d25cc4",
	},
	{
		date: "2026-12-09",
		title: "A measure on each boundary release",
		changes: [
			"`GET /v1/data/{measure-id}/releases` lists every standard boundary release that holds converted series for a measure, and how the measure stands on each. With `on`, it returns every area's value on that release in one period, so a map can be drawn on boundaries the measure was never published on.",
			"Problem responses no longer document a `measure` property. It described retired measure ids, which have answered a plain `not_found` since 2026-11-03, so no request that worked before answers differently.",
		],
		surface: "8540de829788",
	},
	{
		date: "2026-11-24",
		title: "Bounds on converted series values",
		breaking: true,
		changes: [
			"In `GET /v1/data/{measure}/series?on=...`, a `weighted` value now gives its range as `bounds` (`lower`, `upper`) instead of `confidenceInterval`. The range comes from the conversion error model, which backtests each split against published figures, so it is not a confidence interval. A client that read `confidenceInterval` on a converted value should read `bounds`.",
			"`exact` values and the release's own (`native`) values carry no `bounds`. A native value keeps any `confidenceInterval` its publisher gives. A split that the error model has not measured is still a gap, never a value without a range.",
		],
	},
	{
		date: "2026-11-21",
		title: "Splits and merges for more geographies",
		changes: [
			"Output area, LSOA, MSOA, parish and local authority changes are read from the ONS Code History Database as 15 more official-lookup crosswalks, so areas that were ended and created are now split, merged or redistributed events. The change events fall from 47,137 to 20,676. The crosswalk listings gain those 15 entries. No existing field or parameter changed.",
			"The 2009 local authority reorganisation now shows as merges dated 2009-04-01. Wards, ITL areas and a few parishes and output areas are still ended or created where the database has no successor.",
		],
	},
	{
		date: "2026-11-21",
		title: "Legal dates for area change events",
		changes: [
			"Change events (`area_change_event`, `v_area_change`) are dated by the day the change took legal effect where the ONS Code History Database has it: `effective_date` holds that date and `date_basis` is `legal`. Other events keep the later release's edition date with `date_basis` `edition`. The new `edition_date` column always holds the edition date.",
			"Legal dates cover most ward, output area and parish events and many MSOA, LSOA, local authority and constituency events. ITL areas and Scottish Parliamentary constituencies are not in the database and keep edition dates. The `effective_date` of a changed event can now be earlier than before, so a query that filtered on an edition date such as 2021-12-01 should use `edition_date`.",
		],
	},
	{
		date: "2026-11-21",
		title: "Ward splits and merges from the Code History Database",
		changes: [
			"The change events (`area_change_event`, `v_area_change`) gain `basis`: `official-lookup`, `extent-continuity`, `clean-containment` or `publisher-statement`. A split or merge can only have the first.",
			"Ward changes between 2011 and 2026 are read from the ONS Code History Database as 14 more official-lookup crosswalks (ids 211 to 224), so wards that were ended and created are now split, merged or redistributed events. The crosswalk listings gain those 14 entries. No existing field or parameter changed.",
		],
	},
	{
		date: "2026-11-21",
		title: "Area lineage lookup retired",
		breaking: true,
		changes: [
			"`GET /v1/atlas-lookups/area-lineage.json` is no longer served. Where an area went between releases is in the change events (`area_change_event`, `v_area_change`) and the relationship routes. The other atlas lookups are unchanged.",
		],
	},
	{
		date: "2026-11-19",
		title: "Time series on one boundary release",
		changes: [
			"`GET /v1/data/{measure}/series` takes `on=geography/release` for one of the standard releases (`localAuthority/2026-05-uk-bgc`, `ward/2026-05-uk-bgc`, `constituency/2024-07-uk-bgc`, `lsoa/2021-12-ew-bgc-v5`) and returns every period of the measure on it. Each value gives its `method` (`native`, `exact` or `weighted`) and, when converted, its `source` release, rule, basis and crosswalks. `summary` counts the periods by method and lists warnings, and `gaps` says why a period has no value. Requests without `on` are unchanged.",
		],
	},
	{
		date: "2026-11-17",
		title: "Crosswalk checks available as a module",
		surface: "4e9130821397",
		changes: [
			"`GET /v1/modules` lists the optional `crosswalk-checks` module. It can be assembled with core to restore crosswalk edge measurements used by the API.",
			"The OpenAPI schema now describes crosswalk target measurements already returned by the records endpoint. Existing crosswalk responses are unchanged.",
		],
	},
	{
		date: "2026-11-13",
		title: "Datasets list their related topics",
		surface: "eec677cc63c7",
		changes: [
			"A dataset in `GET /v1/datasets` and `GET /v1/datasets/{id}` gains `relatedTopics`: the ids of other topics it is also listed under in the docs. It is left off a dataset with none. It is additive: no existing field or parameter changed, and the `topic` and `theme` filters still match the primary topic only.",
		],
	},
	{
		date: "2026-11-13",
		title: "Population and politics split into more modules",
		breaking: true,
		surface: "d2719d5c4be3",
		changes: [
			"`population-detail` is a new module holding `population`, `population-uk` and the Census 2021 tables `census-2021-ts001`, `census-2021-ts003`, `census-2021-ts007a` and `census-2021-ts021`. Those datasets' `module` is now `population-detail`, not `population`, and `module=population` no longer lists them. Their theme and topic are unchanged.",
			"`politics-sharealike` is a new add-on module holding only the CC BY-SA local election rows for 2016 to 2019. `local-election` stays in `politics`, so its `module` is unchanged. Modules gain `requires` (the modules an add-on needs beside core) and `addOns`, datasets in a module gain `partial`, and topics in `GET /v1/themes` gain `modules`. `module=politics-sharealike` lists `local-election`. `politics` no longer has a `licenceConflict`.",
		],
	},
	{
		date: "2026-11-13",
		title: "Datasets split by geography are merged",
		breaking: true,
		changes: [
			"`regional-gdp-itl1`, `regional-gdp-itl2` and `regional-gdp-itl3` are now one dataset, `regional-gdp`, with the tier as its geography. `school-performance-constituency` is now part of `school-performance`, on geography `constituency`.",
			"The old ids still work. `GET /v1/datasets/<old>` answers 308 to the merged dataset, and `datasetId=<old>` is read as the merged id with `geography` set to the old geography on `/v1/data/*` requests unless you pass one. Responses to a rewritten request carry `content-location`. Series ids in SQLite for the merged datasets are new.",
		],
	},
	{
		date: "2026-11-12",
		title: "Modules carry their manifest",
		surface: "efddb12da319",
		changes: [
			"`GET /v1/modules` gains the manifest fields the data download is built from: `schemaVersion`, `alwaysIncluded`, `compatibility.core`, `licences`, `licenceConflict`, `datasets` and `build`, and each topic gains a `description`. They are additive: no existing field changed.",
			"`licenceConflict` is set when a module mixes share-alike data with other licences, and `licences` is null for a foundation part whose licences are not derived. `build` reports `not-built` with a null size until module databases are built.",
		],
	},
	{
		date: "2026-11-12",
		title: "Datasets and measures carry theme, topic and module",
		surface: "f6ca502a1f36",
		changes: [
			"Datasets and measures, in listings and detail, gain `theme`, `topic` and `module` fields, as the registry files them. They are additive: no existing field or parameter changed.",
			"`GET /v1/datasets` and `GET /v1/measures` accept `theme`, `topic` and `module` filters. An unknown value returns a 400 with the code `unknown_filter_value`, naming the parameter and the values it accepts.",
			"`GET /v1/themes` lists the themes in registry order with their topics, and `GET /v1/modules` lists the modules datasets are downloaded in, each with a dataset count.",
		],
	},
	{
		date: "2026-11-03",
		title: "Measure query parameters take dimension filters",
		surface: "8a0221254f75",
		breaking: true,
		changes: [
			"A `measure` query parameter on `/v1/attribution`, `/v1/relationships`, `/v1/analysis-geographies`, the analysis plan and `include=citation` on an area now names a measure and takes dimension filters, as the data paths do: `measure=recorded-crimes&offence=burglary`, or `dimensions[offence]=burglary`. With several `measure` values a filter applies to each measure that has the dimension. A dimension left out takes its total, `datasetId` chooses between datasets that publish the same members, such as general and local election turnout, and `Content-Location` gives the request as it was read.",
			"Retired encoded ids in a `measure` query parameter, such as `crime-burglary`, return the same 404 as in a path, naming the canonical measure and members. Reviewed human aliases continue to work. Unknown dimensions and members return the same 400 problems as in a path.",
			"Area citations name a measure by its id and `dimensions` rather than by an encoded series id.",
		],
	},
	{
		date: "2026-11-03",
		title: "Retire encoded measure ids in paths",
		surface: "96887961f469",
		breaking: true,
		changes: [
			"Retired encoded ids in data, measure and map join paths return a 404 with the canonical measure and members. Reviewed human aliases continue to work.",
			"Some measure query parameters still accept internal series ids and do not support dimension filters.",
		],
	},
	{
		date: "2026-11-02",
		title: "Measures with dimension filters",
		surface: "9958d13497e9",
		breaking: true,
		changes: [
			"A measure is now the thing measured, and its breakdowns are dimensions: `recorded-crimes` with `offence=burglary` rather than `crime-burglary`, `party-vote-share` with `party=lab` rather than `general-election-lab-vote-share`. The data routes and a map join take each dimension as a query parameter, or as `dimensions[offence]=burglary`, with one member, several separated by commas, or `*` for all. A dimension left out takes its total where one is published, and the response says which member it used in `defaults` and `dimensions`.",
			"`/value` and `/series` answer several members at once as `data.breakdown`, one entry per series, so every crime type for a place, or every ethnic group in an LSOA, is one request. Other operations answer one series and refuse several with the new `ambiguous_dimension` problem and a request for each in `choices`. New 400 problems `unknown_dimension`, `unknown_dimension_member`, and a 404 `no_matching_series`, say what was wrong and what to ask instead.",
			"`GET /v1/measures` lists 51 measures instead of 228 ids. Each lists its `dimensions` and their members, with labels, and its `series`, one per combination of members, with sources. `?q=` searches member names too, so `burglary` and `Labour vote share` find their measure and say which member to filter on in `matchedMembers`. Some measures' labels change to the statistics tables' names, such as `Population` for `population`; the old label stays in `seriesLabel`.",
			"Retired series ids in paths return a 404 naming the canonical measure and members. Some measure query parameters still accept series ids and do not support dimension filters.",
		],
	},
	{
		date: "2026-11-01",
		title: "Find similar areas across selected measures",
		surface: "204216231d17",
		changes: [
			"`GET /v1/areas/{geography}/{code}/similar` finds areas nearest to a target across one to ten numeric measures for one period. It reports the selected method, each measure's scaling statistics, excluded areas, and the values behind each result. Existing requests are unchanged.",
		],
	},
	{
		date: "2026-10-30",
		title: "Rename /v1/geographies to /v1/boundaries",
		surface: "29b2f2539ba8",
		breaking: true,
		changes: [
			"The list of the kinds of area the Atlas holds, each with its latest boundary release, moves from `/v1/geographies` to `/v1/boundaries`, and its operation is now `listBoundaries`. The response is unchanged. `/v1/geographies` answers `308 Permanent Redirect` to the new path, so a client that follows redirects keeps working.",
			"The `links` object on an `unsupported_geography` problem names this list as `boundaries` instead of `geographies`.",
			"The reference page for the list moves to [List boundaries](/docs/v1/reference/geography/list-boundaries), and the old address redirects to it.",
		],
	},
	{
		date: "2026-10-26",
		title: "Deprecate superseded boundary releases",
		surface: "f3c7fb60d63f",
		changes: [
			'A boundary release can now be deprecated. `/v1/boundary-releases` and each release\'s resource carry a `deprecation` record with `deprecated`, an optional `sunset`, `replacedBy` and `reason`. Every response about a deprecated release, including its areas and downloads, sends `Deprecation` and `Sunset` headers and a `Link` with `rel="successor-version"` to the replacement. `/v1/boundary-releases:resolve` and `latest` never choose a deprecated release while its replacement covers the date. No request that worked before fails.',
			"`lsoa/2001-12-ew-bgc`, the thinned 2001 LSOA boundaries, is deprecated in favour of `lsoa/2001-12-ew-bgc-v2`, the publisher's unthinned geometry. It stays published and has no sunset date yet.",
		],
	},
	{
		date: "2026-10-26",
		title: "Publish llms.txt and curl examples",
		changes: [
			"`/llms.txt` on this site lists the front-door routes with a `curl` request for each, and `/llms-full.txt` adds their parameters. Each of those routes' [reference pages](/docs/v1/reference) now has a **Try it** example. The API is unchanged.",
		],
	},
	{
		date: "2026-10-26",
		title: "Identify release artifacts by their stored bytes",
		surface: "2b61c1fc50d5",
		breaking: true,
		changes: [
			"The `/v1/atlas-release` manifest uses `artifacts` to list release files and their hashes. The former `resources` field is removed. Read `artifacts` for the files in the current build, and use the export and map catalogues to discover downloads.",
		],
	},
	{
		date: "2026-10-22",
		title: "Serve CSV exports gzipped",
		surface: "679ec488e471",
		breaking: true,
		changes: [
			"Each format listed by `/v1/exports` may now carry `gzipBytes`: present when the file is stored gzipped, as CSV is, giving its size as sent with `Content-Encoding: gzip`.",
			"A CSV export is no longer served in byte ranges: a request with `Range` gets the whole file. Download it in one request instead.",
		],
	},
	{
		date: "2026-10-21",
		title: "Serve website place and catalogue artifacts",
		surface: "52834368e3ba",
		changes: [
			"The API now serves website place profiles, facts, ward areas and the docs catalogue at `/v1/atlas-pages/{page-id}.json`. Containment and lineage lookups are available at `/v1/atlas-lookups/{lookup-id}.json`. Existing requests are unchanged; artifact shapes follow the website.",
		],
	},
	{
		date: "2026-10-18",
		title: "Queue requests when a worker is busy",
		changes: [
			"A request that arrives while a worker is at its concurrent request limit now waits up to one second for a free slot instead of being refused at once. `503 Server Busy` is now returned only when the wait times out or too many requests are already waiting. Self-hosted instances can tune this with `ATLAS_MAX_QUEUED_REQUESTS` and `ATLAS_QUEUE_TIMEOUT_MS`.",
		],
	},
	{
		date: "2026-10-18",
		title: "Bound map join output work",
		surface: "c9428ec181be",
		breaking: true,
		changes: [
			"Map-resource joins in JSON and Parquet now accept at most 250,000 source records and 16 MiB of uncompressed column payload. Oversized joins return `422 Map Join Budget Exceeded`, with no partial table. Follow `links.data` to retrieve source observations in pages as JSON, CSV or NDJSON.",
		],
	},
	{
		date: "2026-10-18",
		title: "Limit concurrent requests per worker",
		breaking: true,
		changes: [
			"A worker now admits at most 16 active requests by default, configurable with `ATLAS_MAX_CONCURRENT_REQUESTS`. Excess requests return `503 Server Busy` with `Retry-After: 1` without queuing. Retry with backoff. Health, readiness, metrics and preflight requests remain available.",
		],
	},
	{
		date: "2026-10-18",
		title: "Bound large geometry collections",
		surface: "5f2bbbf9901a",
		breaking: true,
		changes: [
			"Children geometry now refuses collections with more than 1,000 children. Children geometry and box queries with a `tier` refuse requests that process more than 250,000 source vertices before simplification with `422 Geometry Budget Exceeded`.",
			"For box queries, reduce `limit` or omit `tier` to fetch identities. For larger geometry collections, follow the refusal's `links.downloads` to the release metadata and its prebuilt downloads. Oversized requests return no partial collection.",
		],
	},
	{
		date: "2026-10-17",
		title: "Early access opens",
		surface: "414774775552",
		changes: [
			"The API is live at `/v1`. Routes, parameters and responses may still change while it's in [early access](/docs/v1/early-access).",
		],
	},
];
