# Database roadmap

Improvements to the precompiled database (`data/build/atlas.sqlite` and its
companions). Collected from a review on 2026-11-05 and refreshed on
2026-11-19 and 2026-11-29. The aim is a database that can be sold as modules and queried by
people and agents, with the boundary intelligence and crosswalks as its core
value.

Priorities: **P0** before selling or exposing SQL to agents, **P1** structure
and product readiness, **P2** cleanup and size, **P3** nice to have. A task
marked **Done** or **Partly done** keeps its number so links stay valid; the
detail is under [Progress notes](#progress-notes).

## Measured state

Measured on the local build of 2026-11-29 (`data-2026-11-29`) unless stated.

- `atlas.sqlite` is 1.44 GB, up from 942 MB on 2026-11-19 and 742 MB on
  2026-11-05. Growth is accepted for now, with no size budget (task 55).
- Largest objects: `observation` 452 MB (23.4M rows), `postcode` 287 MB,
  `area_location` 62 MB, `crosswalk_chain_edge` 74 MB (3.14M rows),
  `crosswalk_edge_check` 46 MB, `area_period_change` 31 MB (1.45M rows, its values read from `observation`),
  `crosswalk_edge` 42 MB plus its two indexes 66 MB, `area_version` 34 MB,
  `area_hierarchy` 31 MB, `crosswalk_weight` 29 MB, `area_change_extent` 24
  MB. Gaps take 3.8 MB: `series_gap` 3.6 MB (241k rows), with the not-carried
  sets in `series_not_carried` and `not_carried_set` 0.2 MB.
- Observations by method: published 18.3M, converted 5.0M, derived 120k,
  modelled 33k.
- Series: 11,777 in all, of which 4,454 `published`, 7,134 `converted`, 183
  `modelled` and 6 `derived`. No `aggregated` series exist.
- `v_series_gap` lists 1.24M gaps, and 1.0M of them are `not-carried`, stored
  as 4,135 references to 71 shared area sets (13,811 rows). The rest, in
  `series_gap`, are `better-route` 84k, `unmeasured-split` 76k, `missing-input`
  76k, `not-combinable` 4k and `no-weight` 1k.
- Crosswalks: 254 with 2.43M edges.
- 12 of 201 measures are refused for conversion, each with its reason in
  `measure_conversion`. The other rules: 147 `sum`, 32 `carry`, 10 `rebuild`.
- The file holds 103 tables, 47 indexes and 24 views. A full count of
  `v_observation_default` (5.59M rows) takes 2.3 s.
- Modules build to `data/build/modules/` (1.6 GB in all): per-module SQLite
  and Parquet, a DuckDB views file and the `crosswalk-checks` add-on.
- SQLite's attach limit is 10 in both the `sqlite3` CLI and `node:sqlite`.

## Status at a glance

| Status      | Tasks                                                              |
| ----------- | ------------------------------------------------------------------ |
| Done        | 1, 4, 5, 6, 11, 14, 15, 25, 28, 30, 31, 32, 33, 34, 44, 46, 57, 62 |
| Mostly done | 2, 3, 10, 16, 19, 20, 21, 22, 23, 47                               |
| Partly done | 7, 8, 9, 17, 27, 35, 39, 42, 58                                    |
| Kept as is  | 12 (measured, keep the wide table), 13 (measured, keep the edges)  |
| Dropped     | 52 (no CI, by choice)                                              |
| Not started | 18, 24, 26, 29, 36–38, 40, 41, 43, 45, 48–51, 53–56, 59–61         |

## Core data quality

| #   | Priority | Status      | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P0       | Done        | Weight every common crosswalk from the smallest held units (2021 output areas, postcode counts), on several bases per edge. Left: Northern Ireland, Scottish dwellings and the area basis on the postcode-overlap crosswalks, now task 56.                                                                                                                                                                                                                                                                                                                                                     |
| 2   | P0       | Mostly done | Stable IDs from append-only registries in `pipeline/ids/`. Left: confirm the seed against the deployed file with `pnpm ids verify` before the next deploy. The postcode lookup's own numbering stays internal.                                                                                                                                                                                                                                                                                                                                                                                 |
| 3   | P0       | Mostly done | Make the database self-contained (boundary release metadata, coverage, editions, selectors and vocabulary in tables). Left: legal effective-date intervals beyond the four recorded polling dates (see #426).                                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | P0       | Done        | Every measure has a conversion rule and reason in `measure_conversion`, with `numerator_id`, `denominator_id` and `weight_id`. Lifting a refusal means holding the missing part as a measure.                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5   | P0       | Done        | Licences in the database: `v_source_terms`, `v_election_terms`, `delivery_licence`. The CC BY-SA 2016–19 local elections were isolated in the `politics-sharealike` add-on, removed once they moved to Democracy Club under CC BY 4.0.                                                                                                                                                                                                                                                                                                                                                         |
| 62  | P0       | Done        | A safe default observation view: `v_observation_default` returns one value for each quantity, area and period, so naive SQL does not double count. Built from `measure_dimension` (breakdown or qualifier, 52 rows), `quantity` (845) and `series_preference` (1,260 ranked series, 129 quantities with more than one). Measured on a copy of the build: one area with every measure 9 ms against 86 ms on `v_observation`, one measure on one release 34 ms against 357 ms, all households on 2021 LSOAs 218 ms against 11.8 s. Choices are in `packages/measures/src/measurePreferences.ts`. |
| 6   | P1       | Done        | Code changes as dated events in `area_change_event`. The website's area lineage is now written from the table, and the API no longer serves `area-lineage.json`. Ward splits and merges now come from the ONS Code History Database lookups. Events are dated by their legal effective date where the ONS Code History Database has one.                                                                                                                                                                                                                                                       |
| 7   | P1       | Partly done | Area versions have an interior point and bounding box, or an explicit gap; published 2021 output-area centroids are used where available. Left: wider population-weighted coverage and GeoParquet boundaries as a module. `area_location` is 62 MB (see task 55).                                                                                                                                                                                                                                                                                                                              |

## Structure and maintainability

| #   | Priority | Status      | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8   | P1       | Partly done | Make the tables canonical and JSON derived. Done: `areas` and `datasets` views removed, postcode dictionaries replaced, crosswalk endpoint fields derived by readers. Crosswalk artifact headers are in build metadata. Left: the remaining kept-in-step representations.                                                                                                                                                                                                                                                         |
| 9   | P1       | Partly done | One compiled form per dataset. Compiled observation artifacts are gone and readers use database payloads. Life expectancy, house price, jobs, unemployment, regional GDP, energy, population density, crime, road collisions, population, elections, the declared indicators and the census family now read the statistics rows rather than payload JSON, and downloads bind to the catalogue's own series. Left: `DatasetDefinition.precompile` and `declaredStatistics` (#528) and the remaining declaration migrations (#708). |
| 10  | P1       | Mostly done | Docs inside the database (`schema_table`, `schema_column`, `schema_guide`, `schema_example`, `search`). The writer and reader share the crosswalk source field mapping. Left: sharing the remaining schema definitions and generating the README tables.                                                                                                                                                                                                                                                                          |
| 11  | Done     | Done        | Ordinary published tables use `STRICT`. FTS tables are managed by SQLite and cannot be STRICT.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 12  | P2       | Kept as is  | Postcode table design. Measured: keep the wide table (see below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 13  | P2       | Kept as is  | Store unchanged areas once, as a span rather than an edge per release. Measured: keep the current shape (see below).                                                                                                                                                                                                                                                                                                                                                                                                              |

Task 12 measured (2026-11-15), on the 363,363 postcodes starting with S
(13.6% of 2,665,797), scaled up and accurate to about 10%. The file then was
268 MB: `postcode` holds one distance per release that has its own value and
shares one `postcode_area_set` row between the 63,452 distinct combinations of
areas.

| Shape                                                                      | Estimated size | Against today |
| -------------------------------------------------------------------------- | -------------- | ------------- |
| Wide `postcode` plus `postcode_area_set` (today)                           | 268 MB         | 1×            |
| Long `postcode_area`, every distance stored (9.8M rows per 363k postcodes) | 1,440 MB       | 5.4×          |
| Long `postcode_area`, distance only where stored                           | 1,330 MB       | 5.0×          |
| Sets and stored distances as long tables, postcodes keep `area_set_id`     | 680 MB         | 2.5×          |
| Postcode to output area only (lower bound, not equivalent)                 | 104 MB         | 0.4×          |

The one-row-per-postcode-per-release shapes cost 5 times the size because the
wide table already shares areas between postcodes and leaves 25 of 29
distances null. Output-area only is smaller but loses the containment and
several-area matches the API returns. A new release adds two columns to a
generated table, and the layout marker (`postcodeAreaLayout`) rejects stale
files. If drift becomes a problem, the third shape is the cheapest way to
remove it.

Task 13 measured (2026-11-20) on a 275 MB copy of the 942 MB build holding only
the tables involved (`area`, `area_version`, `area_hierarchy`, `crosswalk`,
`crosswalk_edge`, `crosswalk_edge_check`, `crosswalk_weight`), so each saving is
an absolute figure from `dbstat` after `VACUUM`. The premise holds: 1,013,570
`area_version` rows for 306,762 areas, and 636,189 of the 674,461 identity edges
are same-code extent-continuity edges that join two versions of one area. They
chain into 284,349 spans, an average of 2.2 release pairs each.

| Shape                                                                 | File size | Saved   | Common reads against today                                  |
| --------------------------------------------------------------------- | --------- | ------- | ----------------------------------------------------------- |
| Today                                                                 | 274.6 MB  |         | Crosswalk of 175k edges 326 ms, edge lookup by code 0.02 ms |
| (a) Edges as `area_span`, expansion view, `crosswalk_edge_check` kept | 251.1 MB  | 23.5 MB | 438 ms (1.3×), edge lookup by code 1,869 ms (90,000×)       |
| (a) as above, and the 636k check rows dropped                         | 220.5 MB  | 54.1 MB | Not equivalent, the API returns the checks                  |
| (b) Shared `area_attr` row for name, area_m2, population, aliases     | 270.0 MB  | 4.6 MB  | Same (181k versions with names 144 and 150 ms)              |
| (c) Hierarchy rows as spans                                           | not built | 3.4 MB  | Not built, see below                                        |

- **(a) Identity edges as spans.** The spans expand to exactly the 636,189
  edges they replace (same rows, no extras, checked against the old build with a
  throwaway script). The saving is the edge rows (36.5 to 26.8 MB) and their two
  indexes (29.1 to 20.6 MB each), less 3.3 MB for the span table: 23.5 MB, under
  the 30 MB bar. Every same-code edge also has a `crosswalk_edge_check` row
  (`widest_difference_m`, `check_source_share`, `check_target_share`), and the
  crosswalk API returns those, so the check rows stay per release pair and a span
  cannot replace them. Dropping them would save 54.1 MB but change the API
  responses. The expansion view is slow because it joins `crosswalk` and
  `area_version` twice per span and cannot use `crosswalk_edge_from`: the
  crosswalk read by id goes from 25 to 151 ms, one area's history from 173 to
  430 ms, and an edge lookup by code from 0.02 ms to 1.9 s. The API read of a
  whole crosswalk with its checks goes from 326 to 438 ms (1.3×), over
  the 20% limit, and every reader of `crosswalk_edge` (`areaHierarchy`,
  `areaChangeEvents`, `buildCrosswalkWeights`, `crosswalkSteps`, the relationships
  package) would read the view.
- **(b) Repeated version attributes.** Only 361,883 of the 1,013,570 versions
  carry distinct attributes, but the attributes are small: `area_version`
  falls from 33.3 to 21.5 MB, and the shared `area_attr` table costs 7.1 MB. Names
  and areas are a few bytes per row, so the 64% repetition saves 4.6 MB. Reads
  that join the shared row cost the same (a release of 181,408 versions: 144 and
  150 ms).
- **(c) Hierarchy rows.** `area_hierarchy` plus its parent index is 44.3 MB and
  is derived from `crosswalk_edge`. The rows differ per release pair because the
  child and the parent move on separate release calendars: of 1,245,704 rows,
  only 95,992 have a next row where both child and parent advance one release,
  which would save about 3.4 MB. Even counting rows where only the child
  advances (251,828 more) the saving is about 14 MB, and the best case of one
  row per distinct area pair (509,348) is 26 MB.

None clears both bars (about 30 MB saved, no common read more than 20% slower),
so the current shape stays: one `area_version` row per release, one edge per
release pair, and the hierarchy derived from the edges. The check rows are
measurements, not repetition, so the 100 MB in the task row was an overestimate
of what repetition costs: the repeated parts total 23.5 MB for edges, 4.6 MB for
attributes and a few MB for hierarchy rows.

## Size and query performance

| #   | Priority | Status      | Task                                                                                                                                                                                 |
| --- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 14  | P1       | Done        | `ANALYZE` and `PRAGMA optimize` at the end of the build, and indexes for ad-hoc queries.                                                                                             |
| 15  | P1       | Done        | `observation_area` index dropped; readers use the primary key.                                                                                                                       |
| 16  | P1       | Mostly done | Parquet (zstd) alongside SQLite. The module build writes Parquet per module with a DuckDB views file. Left: publish it as a download with the versioned bundles (task 53).           |
| 17  | P2       | Partly done | `crosswalk_edge_check` sits in the optional `crosswalk-checks` module for sold builds (saves 46 MiB), but still ships in the serving `atlas.sqlite`. Moving `payloads` remains open. |
| 18  | P3       |             | Store postcode distances in metres, not centimetres. Probably tens of MB, not measured.                                                                                              |

Rejected: storing each series as a packed array per period. It was about
20 MB and made whole-map reads 60× faster, but single-area reads 50× slower,
and it can't be queried with plain SQL. Parquet gets the same size and stays
queryable.

Kept on purpose: converted series stay in `atlas.sqlite` (2026-11-30). Moving
them to an attached module saves 1.8 to 7.5% of the file. It makes
`/series?on=` 2 to 15% slower, and adds a second file to publish and swap. See
[converted-series-placement.md](converted-series-placement.md).

## Modules

| #   | Priority | Status      | Task                                                                                                                                                                             |
| --- | -------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 19  | P1       | Mostly done | Build modules separately, deliver one assembled SQLite file per purchase (`pipeline/src/modules/`, `pnpm delivery:create`). Left: bundles for sale and their sizes.              |
| 20  | P1       | Mostly done | Core assigns every ID, through the `pipeline/ids/` registries.                                                                                                                   |
| 21  | P1       | Mostly done | Modules point only at core. `core_denominator` copies the denominators modules need.                                                                                             |
| 22  | P1       | Mostly done | Core lists every module and its datasets (`module`, `module_dataset`, `module_view`).                                                                                            |
| 23  | P1       | Mostly done | Module compatibility key, checked by the assembler. Left: a full manifest per module (version, sources, licences, row counts, hashes), with `docs/data-organisation.md` task 12. |
| 24  | P2       |             | Release manifest and changelog with diffs between releases (areas, series, values). Raised from P1: versioned bundles (task 53) need it, and stable IDs (task 2) now allow it.   |

Suggested modules are listed in `docs/data-organisation.md`, "Modules".

Converted series ship in their dataset's module, and stay in the serving
`atlas.sqlite` rather than an attached module. See
[converted-series-placement.md](converted-series-placement.md).

## Precomputations

| #   | Priority | Status      | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | -------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 25  | P0       | Done        | Every convertible measure rebuilt on the latest local authorities, wards and constituencies and 2021 LSOAs, each scored. See `docs/conversion-accuracy.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 26  | P1       |             | Roll up every area to its parents (LSOA → MSOA → local authority → region → country), only for measures that can be summed or rebuilt as a ratio.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 27  | P1       | Partly done | Rebuild rates from numerator and denominator (per 1,000 residents or households, using core denominators), never by averaging rates. The claimant rate, recorded crime per 1,000 residents and public EV chargers per 10,000 residents are rebuilt as summed counts over summed population on every release that holds both (`pipeline/src/storage/countRates.ts`, `rate_input`). Left: data catalogue and `/v1/measures` entries for the rebuilt rates, the `named` counts in `COUNT_DENOMINATORS`, the claimant rate on the 2022-12 and 2024-05 authorities (no single-year ages there) and crime on community safety partnerships (no population there). |
| 28  | P0       | Done        | A coverage table, `series_coverage`, with `v_coverage` (one row per series and period: method, default, share of the release, nations, conversion quality) and `v_coverage_missing` (combinations with no series, and why), so agents check what is answerable before querying (#641). Written at assembly after `series_preference`, split with the modules that own the series. Measured on the local release: 9,349 rows (10.7 million observations), 258,048 bytes by dbstat, 17 s to compute, queries in 1 to 10 ms. 1,447 rows cover under half their release. Left: an API and MCP endpoint (#635).                                                  |
| 29  | P3       |             | Ranks and deciles within each nation, as views rather than stored values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Attribution of derived data

| #   | Priority | Status | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | -------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 30  | P1       | Done   | `series_input` lists every input of a converted series, with `series_crosswalk` and `series_conversion` for its route, rule, weight basis and quality.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 31  | P0       | Done   | `v_series_attribution` (one row per series and contributing source: publisher, licences, commercial use, ShareAlike, `via`, `depth`, `vias`) and `v_series_terms` (one row per series: sources, licences, commercial use as the minimum and ShareAlike as the maximum over sources, unknown when any is) walk the dataset, crosswalk and crosswalk weights, boundary releases, `series_input`, models and their inputs, and the election licences (#640). The walk is materialised at assembly as `series_source`, `series_source_licence` and `series_notice`, which also splits it with the modules. Model inputs are now resolvable references, and the build fails on an unresolved key, a series with no source, or a licence with no attribution text. Measured on the local release: 12,420 source rows over 2,849 series, 2,624 commercial-safe and not ShareAlike, 225 ShareAlike, none unknown; one series in 12 ms, all series in 48 ms, 0.3 s to write; a recursive view over the same tables took 124 ms for all series and could not apply election licences. |
| 32  | P2       | Done   | `v_series_terms.attribution` is a ready-to-print string per series: publishers once, each licence statement once, then the notices sources and boundary files ask for (OS and Royal Mail), built from `licence.attribution` and the source citations.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## New derived products

Precomputations chosen for what people can't easily get elsewhere. "Held"
means the data is already in the build. Anything estimated is stored as
`modelled`, with its method and inputs recorded, so an estimate never passes
as published data.

### Relationships between areas

| #   | Priority | Status      | Task                                                                                                                                                                                                                                                                                                 | Data                          |
| --- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 33  | P0       | Done        | Old code → current code in one step: store chained crosswalks as direct lookups (any ward code since 2011 → 2026 wards), combining weights and recording the accumulated error (#639). The conversion routes already chain internally.                                                               | Held                          |
| 34  | P0       | Done        | How much each area changed between releases: share of land and of residents that moved, and a "materially changed" flag (#414). `area_change_extent` and `v_area_change_extent`; land is unmeasured for most splits and merges.                                                                      | Held                          |
| 35  | P1       | Partly done | Direct parent and child links are in `area_hierarchy`. Left: one flat hierarchy table, one row per small area with its parent at every level, each marked exact or best-fit (#427).                                                                                                                  | Held                          |
| 36  | P1       | Partly done | [Postcode district and sector crosswalks](postcode-area-crosswalks.md) onto held ward, Westminster constituency and council releases, weighted by live small-user postcode count or estimated residents. The source is the held ONSPD snapshot. Historical postcode cohorts and recodes remain open. | Held (ONSPD, postcode atoms)  |
| 37  | P1       |             | GP practice → LSOA, weighted by registered patients. NHS ODS codes are now stored as area identifiers.                                                                                                                                                                                               | New source (OGL)              |
| 38  | P1       |             | Neighbours stored per release: shared border length, touch-at-a-point flag, coastline length. Today computed at request time (`packages/areas/src/spatialResolver.ts`).                                                                                                                              | Held (geometry store)         |
| 39  | P1       | Partly done | Published 2021 England and Wales output-area centroids are stored. Left: derive population-weighted centroids for other area versions.                                                                                                                                                               | Held                          |
| 40  | P2       |             | Census commuting flows (origin to destination) on any geography.                                                                                                                                                                                                                                     | New source (Census 2021, OGL) |

### Denominators and summaries

| #   | Priority | Status            | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Data |
| --- | -------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 41  | P1       | Steps 1 to 3 done | Population for every area, every year, every release, by rebuilding mid-year estimates onto each release. Also widens what conversions can split, since only total population is backtested on a split. Step 1 converts the estimates already held, as a total of persons of all ages, onto every ward, authority and constituency release (`planPopulationReleases`): 43 series, 112,996 values (3,346 split, with bounds), atlas +4,059,136 bytes (0.39%). Authorities from 2023-05 hold 2011 to 2024; every other release holds 2022 only, from the ward estimates, with 52,902 `not-carried` gaps on old releases. Step 2 adds official small-area totals and feeds them into the same conversion, finest source per nation first: `population-lsoa` (ONS, England and Wales, 2011 to 2024), `population-data-zone-scotland` (NRS, 2011 to 2024) and `population-data-zone-ni` (NISRA, 2021 to 2024), 618,016 values in `population-detail`, atlas +15,491,072 bytes (1.50%). LSOA estimates reach authorities from 2023-05, and through the ONS LSOA to ward and constituency lookups the 2024 to 2026 wards and the 2024 constituencies, every year; Scottish data zones reach Scottish wards, constituencies and authorities; NI data zones reach the 2025 and 2026 authority releases. Step 3 adds the nations' own mid-year estimates by single year of age and sex for council areas and districts: `population-council-scotland` (NRS, 1981 to 2025, 393,120 published values) and `population-district-ni` (NISRA, 2001 to 2025, 75,075 published values), ranked after the data zones and `population` and before `population-uk`, so they fill the years the finer sources lack; England and Wales defaults unchanged, atlas +20.6 MB (1.8%). Their total of persons of all ages is also converted onto the standard releases, ranked last, adding 992 Scottish and 231 Northern Irish cells on the 2026-05 authorities and changing no existing value. They need a new data release before other checkouts can build. Left: the rest of [data-gaps.md](data-gaps.md#3-population-on-every-release). | Held |
| 42  | P1       | Partly done       | A per-person version of every count measure, naming its denominator. Every count names its denominator, or `none` with a reason, in `packages/datasets/src/declaration/countDenominators.ts`, and the build fails on one that does not. Three are built (task 27). Left: the counts marked `named`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Held |
| 43  | P1       |                   | Summaries of small-area measures for larger areas: population-weighted mean, share of residents in each national decile, spread.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Held |
| 44  | P1       | Done              | Change between periods on fixed boundaries, with changes caused by boundary moves flagged (#414). `v_area_period_change`, served with the `on=` series route as `changes`. Left: the website control.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Held |

### Analytical products

| #   | Priority | Status      | Task                                                                                                                                                                                                                                                                                                                                                             | Data                                                                                   |
| --- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 45  | P1       |             | Statistical neighbours: for each council (and ward), the 15 most similar areas across standardised measures, with the measures that drove the match.                                                                                                                                                                                                             | Held                                                                                   |
| 46  | P1       | Done        | Notional election results re-estimated on new boundaries: the 2019 general election on 2024 seats, and local elections on wards new at each review since 2018. Shipped as `modelled` series, open in `politics` and share-alike in `politics-sharealike`, since merged into one open model in `politics` (#415, [notional-elections.md](notional-elections.md)). | Held                                                                                   |
| 47  | P2       | Mostly done | Election metrics on fixed boundaries: notional `valid-votes`, `majority` and `party-vote-share-change` per model on the 2024 seats. Swing and marginality follow from them. Left: turnout change, which needs notional electorates.                                                                                                                              | Held                                                                                   |
| 48  | P2       |             | A UK-wide deprivation index on one scale. Stored as `modelled`.                                                                                                                                                                                                                                                                                                  | Held (IMD, WIMD, SIMD, NIMDM)                                                          |
| 49  | P2       |             | Distance from every LSOA or postcode to the nearest GP, school, hospital, station and EV charger, by road where possible.                                                                                                                                                                                                                                        | OS Open Roads and EV chargers held; facilities from NHS ODS, GIAS and NaPTAN (all OGL) |
| 50  | P3       |             | Age-standardised rates for health measures.                                                                                                                                                                                                                                                                                                                      | Partly held                                                                            |
| 51  | P3       |             | Small-area estimates, stored as `modelled` (#433).                                                                                                                                                                                                                                                                                                               | Held                                                                                   |

## Added 2026-11-19

| #   | Priority | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Why                                                                                                     |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 52  | Dropped  | Dropped 2026-11-29: GitHub Actions is off by choice (too slow, too many minutes). Run `pnpm check`, and a full `pnpm data:build --verify` before publishing, on the local machine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | About 1,000 commits landed in two weeks with no end-to-end build in CI.                                 |
| 53  | P0       | Build data off the production server and publish a corrected build quickly (#711): build locally, copy only the files the servers read to a new versioned directory on the server, switch to it in one step and keep the previous one for an instant switch back. `atlas-release.json` already gives the release id and content hashes to check the copy against.                                                                                                                                                                                                                                                                                           | Modules exist, but there is no versioned way to ship or roll them back.                                 |
| 54  | P0       | Shrink the v1 API surface before launch (#714).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Early access is the last cheap time to remove routes.                                                   |
| 55  | P3       | Size: shrink `area_location`, store repeated text in `series_gap` and `crosswalk_edge` as codes, and stop shipping `crosswalk_edge_check` in the serving file once the API can read it from its module. Done: the 1.0M `not-carried` rows of `series_gap` are shared area sets behind `v_series_gap` (schema version 7), taking `series_gap` from 17.6 MB to 3.8 MB for all gaps. `area_location` stores its coordinates as integer microdegrees behind `v_area_location` (schema version 9), taking it from 89.8 MB to 61.7 MB; coding its `method` and `gap` text would save about 23.6 MB more. No size budget: growth is accepted for now (2026-11-29). | `atlas.sqlite` grew from 742 MB to 1.44 GB in three weeks.                                              |
| 56  | P1       | Close the weight gaps: Northern Ireland small-area counts (NISRA data zones or postcodes), Scottish dwellings, and at least one backtest case with its truth in Scotland and one in Northern Ireland.                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Nothing in Northern Ireland can be split, and the error factors are untested outside England and Wales. |
| 57  | P1       | Done: uncertainty on converted series (#411). Every estimated converted value has `lower` and `upper` from the error model (81,515 values, 116 series, 1.3 MB), served as `bounds` by the release series route. Bounds are wide (median half width 23.69%, median error 0.165%).                                                                                                                                                                                                                                                                                                                                                                            | Customers need to know which converted values to trust.                                                 |
| 58  | P2       | Partly done: population by single year of age, ward to constituency, is backtested and shipped as 27,027 estimated values with bounds. Jobs, emissions, energy use and pupils need no truth, as they convert by exact regrouping. Left: 1,638 ward to authority values on a route that mixes two methods, and 58 Welsh deprivation values.                                                                                                                                                                                                                                                                                                                  | Each passing backtest unlocks a measure. Population and its age groups are split today.                 |
| 59  | P1       | Archive downloaded source files (#634), keyed by the release that used them. Each `data-YYYY-MM-DD` GitHub release already keeps the raw files of its build as tarballs, and `data-release.json` pins the tag and each tarball's SHA-256. Left: each file's URL, retrieval date and own hash, and keeping a revised publication beside the old one.                                                                                                                                                                                                                                                                                                         | Versioned bundles (task 53) are only reproducible if their inputs are kept.                             |
| 60  | P1       | Host the MCP server with validate, convert and join tools (#635), after tasks 28 and 31.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The way agents reach the database.                                                                      |
| 61  | P2       | Keep this roadmap current: update a task's status in the same PR that changes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | This file had fallen two weeks behind main.                                                             |

## Suggested order

1. Before the next deploy: confirm IDs against the deployed file (task 2).
2. Make a bad build quick to correct: task 53. Tasks 24 and 59 can follow.
3. Make the database answerable by agents: tasks 33, 28 and 31, then 60.
4. Settle the public shape while early access allows change: task 54.
5. Trust in converted values: tasks 34, 57 and 56, then 41 (which feeds 27 and 42).
6. Size, when it starts to matter: task 55.
7. Remaining precomputations: tasks 26, 27, 35 and 43.
8. New derived products: 36 with 37, 45, 38, then the rest of 39–51.
9. Refactoring alongside: tasks 8–10.

## Progress notes

- **Task 1** (2026-11-08): the non-exact edges carry weights on up to four
  bases (postcodes, residents, households, dwellings) summed from postcodes
  and output areas. 26 `postcode-overlap` crosswalks give each ward its every
  constituency, where `best-fit` stays the one-to-one lookup. The stages take
  about 2 and 5 minutes and 1 GB. See `data/build/README.md`, "Weights from
  small-area counts".
- **Task 2** (2026-11-08): 15 namespaces, 1.37M keys, 14 MB (3 MB
  compressed), 214 files, one per release for areas, seeded from the
  2026-11-04 build so no existing id changed. Order is stored apart as
  `inventory_position`, and `area_release` is now `id` and `release`. The CI
  workflow checks the registries against the base branch (Actions is off by
  choice, so run `pnpm ids check --base origin/main` locally). See `docs/stable-ids.md`.
- **Task 3**: `area_release` stores the inventory and registry on one stable id
  with a foreign key to `geography(slug)`. Country, source, validity and edition
  data join by `release_id`. Each release stores the reference year and
  month of its edition, and `boundary_release_edition` answers "which
  snapshot was current on date X?". This orders the held snapshots and is not
  a legal effective-date interval. Four polling dates are recorded in
  `boundary_release_validity`. Missing evidence is not a claim of invalidity.
- **Measure semantics**: `measure` links structured `unit` and `universe`
  references and records `statistic`. Build validation checks aggregation
  components, unit consistency and additive conversion. Every measure now
  names a universe, or is listed in `NOT_APPLICABLE_REASONS` with the reason it
  has none, and the build refuses `unknown`. Band D council tax is a charge
  per Band D equivalent dwelling (universe 38), the house price to earnings
  ratio has no entity base, and electricity and gas consumption are over
  energy meters. Five weighted means still have no linkable weight
  (`MISSING_WEIGHT_EXCEPTIONS`), because conversion reads a weight from the
  same dataset and area vintage as the measure: the PM2.5 population-weighted
  pair, Band D council tax (the tax base is not published), mobile area
  coverage (land area is in `land-area`) and Progress 8 (the exact Progress 8
  pupil count is not published, and key stage 4 pupils is a different count).
  Measures with `aggregation = none` carry a refusal reason that names the
  missing part. The temporary accommodation rate would become a ratio once the
  publisher's household count, already in the source table, is published.
  `measure.value_kind` and `measure.unit` are no longer stored. Declarations
  state `statistic` and a unit that resolves to `unit_id`, readers join `unit`
  for the label, and the public `valueKind` and unit text are derived by
  `legacyValueKind` and the unit label so the v1 surface is unchanged.
  Replacing them in the v1 surface (#714) is the follow-up.
- **Task 4**: turnout is weighted by the electorate and background air quality
  by its grid cells, so both are rebuilt. Every other refused rate, share,
  mean and index names the part that is not held (for example the 16 to 64
  population behind the claimant rate).
- **Task 6** (2026-11-15): components of identity crosswalk edges are
  classified as renamed, recoded, split, merged, redistributed, ended or
  created (`pipeline/src/storage/areaChangeClassifier.ts`). 62,294 events and
  71,858 members add 7.5 MB. Dates are edition dates (`date_basis =
'edition'`). Extent continuity crosswalks only link unchanged extents, so
  splits and merges of wards, output areas and parishes show as ended plus
  created. Only the official lookups (local authorities 2022-12 to 2023-05 and
  2024-12 to 2025-05, LSOA 2011 to 2021) hold true splits and merges.
  Follow-up 1 (2026-11-21): extent-continuity crosswalks' redrawn areas are
  `redrawn` events and their realigned areas carry `realigned = 1`; a publisher
  lookup that declares no purpose counts as an identity crosswalk. That gives
  58,856 events and 73,420 members. The website's lineage is compiled from the
  tables by `pipeline/src/atlas/areaLineageFromEvents.ts` and stored as the
  `area-lineage` website asset; the API route and `successorArea` are gone from
  the lookup path.
  Publisher-confirmed replacements of the Scottish 2011 data zones and the
  pre-2026 Senedd constituencies add ended and created events for the codes
  present on only one side. A compiled identity lookup takes precedence when
  available.
  Follow-up 2 (2026-11-21): the ONS Code History Database's ward history is
  read as 14 more official lookups (ward 2011-12 to 2015-12 through 2025-12 to
  2026-05, crosswalk ids 211 to 224; four of the pairs have no change in it),
  next to the 2024-12 to 2025-05 lookup and the 2010 to 2024 constituency
  lookup the events already used. Ward ended and created events fall from
  6,330 and 5,331 to 88 and 87, and the wards they held become 235 merged, 29
  split and 1,260 redistributed events (from 2, 2 and 49). `basis` says how
  each event was found: `official-lookup`, `extent-continuity`,
  `clean-containment` or `publisher-statement`. A lookup pair takes the same
  pair's extent-continuity crosswalk's redrawn and realigned findings and its
  recodes where the lookup lists neither area, and the lineage still follows a
  ward the continuity crosswalk succeeds when the lookup makes it a
  redistribution. 47,137 events and 73,424 members. Weighted ward crosswalks
  exist only between the hub releases, so successors were not derived from
  postcodes or output areas; the 88 and 87 left are wards whose lookup chain
  runs through a release the atlas does not hold.
  Follow-up 3 (2026-11-21): the ONS Code History Database's dated pairs and
  the first and last use of each code are fetched as a lookup source
  (`core/lookups/code-history/2026-06-uk`, Open Government Licence;
  `pipeline/src/sources/fetch-ons-code-history.ts`). `effective_date` is the
  legal date and `date_basis` is `legal` where an event matches it: first by
  an operative date of a predecessor and successor pair the event links, then,
  for a created or ended area, by the day its code came into or went out of
  use. A date counts only between the earlier edition's date and the end of
  the later edition's month, which drops the 1 January 2009 dates of the bulk
  recode, and the earliest such date is used (no event had two in-window
  dates that differed). Renamed and redrawn events, events with no match and
  geographies the database does not cover keep the edition date
  (`date_basis = 'edition'`); `edition_date` holds the edition date for every
  event. The event counts are unchanged (47,137 events, 73,424 members).
  Matched of events: ward 3,115 of 3,223; output area 33,417 of 33,453; parish
  879 of 974; constituency 134 of 157; MSOA 544 of 1,344; LSOA 2,962 of 7,755;
  local authority 49 of 111; ITL1 to ITL3 and Scottish Parliamentary
  constituencies 0 (not covered). A legal date can be up to 30 days after the
  edition date, because an edition date is the first of its month. Without
  the source the build warns and every event keeps its edition date.
  Follow-up 4 (2026-11-21): the Code History Database's named pairs for
  output areas, LSOAs, MSOAs, parishes and local authorities are read as 15
  more official lookups (`*-official-history` crosswalks), so most of the
  areas that were ended and created are split, merged or redistributed
  instead. The 2008 to 2009 local authority release uses the old ONS codes,
  so its pairs are re-keyed through the database's equivalents file
  (`local-authority-legacy-codes.geojson`, 62 pairs); the 2009 reorganisation
  is now 8 merges dated 2009-04-01. Events fall from 47,137 to 20,676 and
  members stay at about 73,460. What remains ended or created: wards 88 and
  87 (no successor in the database), ITL2 and ITL3 areas (not covered),
  parishes 12 and 8 and output areas created 41. Matched to a legal date:
  output area 9,264 of 9,300; LSOA 1,625 of 6,418 (most of the rest are
  renamed); MSOA 225 of 1,025; parish 283 of 380; local authority 35 of 53.
  The new lookup files need a new data release.
- **Task 10** (2026-11-15): the build fails when a table, view or column has
  no description, or a description names something that does not exist.
  `search` added 25 MB.
- **Task 14** (2026-11-11): `ANALYZE` and `PRAGMA optimize` run on the
  vacuumed copy before it is renamed into place; the atlas and modules pass
  foreign-key and integrity checks. The three indexes and statistics added
  46 MB. A lookup by code fell from 19.0 to 0.013 ms, versions by `area_id`
  from 15.8 to 0.008 ms, edges by `from_version_id` from 35.6 to 0.008 ms.
- **Task 15** (2026-11-11): restoring the index would cost 122.8 MB and does
  not help a place read (0.13 ms per area through the primary key against
  0.14 ms with it, warm cache).
- **Task 25**: 1,438,388 regrouped values and 572 estimated ones, each series
  scored for exact share and coverage. Refused measures and unrouted pairs are
  in `conversion_skip`. The API serves one area's series on a standard release
  with `on=` (`docs/time-series-on-one-release.md`). 963 wards are not carried
  onto the 2026 wards because a ward series by age cannot be split.
- **Task 62** (2026-11-19): `v_observation_default` ranks each quantity's
  series (published, aggregated, modelled with an open model first, converted,
  then a declared dataset order) and reads the best series for each area and
  period with a `NOT EXISTS` on the `observation` key, so no copy of the
  observations is held. It falls through only on a missing row, not on a NULL
  value. The build fails on an undeclared dimension role, on a tie between
  series that share an area and period, and on a repeated quantity, area and
  period (3 s). Measured on a copy of the local release (944 MB), warm: one area
  with every measure 9.3 ms (`v_observation` 85.6 ms); population on 2021
  LSOAs 34 ms (357 ms); households on 2021 LSOAs 218 ms (11.8 s); unemployment
  on 2024 local authorities 10 ms (73 ms). No index was added.
- **Task 33** (2026-11-20): `crosswalk_chain` joins each older release of a
  geography to its current release by the route the converter would take
  (`pipeline/src/conversion/chains.ts`, written by
  `pipeline/src/storage/crosswalkChains.ts`). `crosswalk_chain_edge` holds one
  row per old area and current area with the combined `weight`, `at_risk`,
  `pruned`, `estimated_share`, bounds and a `complete` flag, so an old code
  reaches the current areas in one join through `v_crosswalk_chain_edge`. A
  chain that is exact on every basis is stored once. Stored as tables, since
  a query cannot compose the routes: assembly takes 8 s inside its transaction
  (about 3 s reading the steps, 4 s composing, the rest writing): 158 chains over 956 hops and
  1,220,796 edges, adding 28.4 MB (+3.0%) to `atlas.sqlite` in a full build.
  214,956 old areas lose some or all of their value, listed by
  `v_crosswalk_chain_gap`; only the 1,591 that edges cannot show (a named
  reason, or part of the value still arrived) are stored, since an inventory
  area with no edge and no row is in no crosswalk of a step. A chain starts
  only from the areas in the old release's inventory. 13 older releases have no
  route to the current one and get no chain. 11 lack a crosswalk that carries a
  value to the next release of their geography: the seven
  `historicalConstituency` releases from 1918 to 1997 and the 2023-04
  `integratedCareBoard` (no crosswalk at all), the 2017-05 and 2023-05
  `countyElectoralDivision` releases, and the 2011 `dataZone` (only a
  containment to intermediate zones). One, `nhsEnglandRegion` 2022-07, has a
  crosswalk, but it is `area-overlap`, which is deliberately not a carrying
  method (5 of its 7 regions are the same area in 2024-01). One, `dataZone`
  2021-ni, is a Northern Ireland release in a Scottish geography, which looks
  like an ingest classification fault rather than a missing crosswalk, so it
  is left out of the chains rather than given an invented Scottish successor.
  Three `postcode-overlap` crosswalks join the releases that had no route
  before: `localAuthority` 2009 to 2011 (the 00xx codes became Exx, so no code
  is shared and `extent-continuity` has no sample to judge noise from), which
  routes `localAuthority` 2008 and 2009, `scottishParliamentaryConstituency`
  2022 to 2026 (routes the three releases before 2026) and
  `seneddConstituency` 2022 to 2026 (routes the 2022 release). Their minimum
  source coverage is 0.998, 0.993 and 1. The Scottish dwellings basis is
  thinner (45 of 111 edges), so 28 areas show as gaps on it. Ids are in
  `pipeline/ids/crosswalk-chain.txt`.
  No API route serves the chains: the documented join is `v_crosswalk_chain_edge`
  with `v_crosswalk_chain_gap` (worked examples in the schema docs and in
  `docs/sqlite-schema-design.md`), and an API reader would use the stored tables
  `crosswalk_chain_edge` and `crosswalk_chain_gap`. The public shape waits for the
  v1 surface review (task 54) and the MCP server (task 60).

- **Task 57** (2026-11-20), scoped to what is stored, not yet shipped wider. The
  row said no series carries bounds. One does: the constituency population split
  onto authorities (`estimates: true` in `convertedPlan.ts`), 572 values with
  status `estimated`, `lower` and `upper` from `boundsOf` and one
  `series_estimate` row each, served by the release series route as
  `confidenceInterval` and `exactShare`. The other 1,022 converted series are
  regrouped whole areas, `derived`, with no bounds because nothing was
  estimated. A split value is kept only where the plan asks for estimates, the
  measure's split is backtested and one measured method factor covers its route, so 88,827 values in 572 series are
  `unmeasured-split` gaps: 30,236 (150 series) are on one measured method, 22,825
  (72) mix two measured methods, 27,523 (329) cross an `extent-continuity` hop,
  which has no factor, and 8,243 (21) cross no measured method. Opting the 150
  into estimates ships nothing (a dry run of the converter with `estimates` on for
  every standard release gave the same 572 estimated values and 88,827 gaps). Only
  a total population is allowed to split (`BACKTESTED_SPLITS` in `rules.ts`), and
  the 150 are age and sex breakdowns of population (27,027 values, never split),
  party votes (2,247) and turnout and electorate (962). So the wide bounds are not
  what withholds them: no split of those measures has a published truth to
  measure it against, which is task 58. (Task 58 has since shipped the age and
  sex breakdowns of population: see below.) The chain columns are not
  re-derived for converted values. `boundsOf` already computes the same bounds
  from the same `at_risk` and `pruned`, and `complete` is true for every shipped
  value, since a missing input is a `missing-input` gap and not a short value.
  What changed here is a built check (`tests/built/convertedBounds.test.ts`):
  a converted value is `derived` or `estimated`, a regrouped value has no
  bounds, a split value has bounds that hold it and one `series_estimate` row, and a
  withheld split holds no value.
- **Task 57** (2026-11-24), shipped wider. Every estimated converted value
  in the built atlas has both bounds (81,515 values, 116 series) and no derived
  one has either. The release series route now names them `bounds`, not
  `confidenceInterval`, since they are the error model's range and not a
  confidence interval; a native value keeps its publisher's interval. A
  hand-checked unit test pins one split's bounds to `boundsOf`. The bounds
  add about 1.27 MB (0.1%) to `atlas.sqlite`. No download carries a converted
  value. Left: the bounds are still wide, and the amount at risk is not stored,
  so a client cannot narrow them.
- **Task 58** (2026-11-20), scoped to population by single year of age, ward to
  constituency. The row's premise was partly wrong: jobs, emissions, energy use
  and pupils already convert, by exact regrouping of authorities, and an exact
  regrouping has no error to measure, so they need no truth. What was withheld was
  the 27,027 age values of the ward 2023-12 to constituency 2024-07 split
  (`unmeasured-split`, 91 age series), because the one factor held was fitted on a
  total population. The constituency population by age and sex is now ingested
  (`population-constituency`, 273 series) and is the truth. The factor is now
  fitted per method, basis and measure class (`populationClassOf` in
  `backtestCases.ts`), and the converter looks it up the same way. Persons are the
  fit (`split-ward-constituency-age-persons`, 22,468 values after 4,559
  pruned-only ones, factor 6.90 against 1.03 for the total, median factor 0.242,
  95th percentile 1.019, maximum 6.895); male and female are held out
  (`split-ward-constituency-age-by-sex`, 54,044 values). Persons: 100% inside the
  bounds, median error 0.293%, median half width 12.08%, 95th percentile 47.77%,
  worst error 55.21% (Reading Central, age 19). Held out: 100% inside, median
  error 0.352%, median half width 12.04%, worst 58.45%. In the atlas 27,027
  values are `estimated` with bounds (median half width 12.09%, 95th percentile
  47.75%, widest 157.47%, 88 with a lower bound of 0), 25,116 are exact, 182 are
  `missing-input` and none is `unmeasured-split`. `unmeasured-split` falls from
  88,827 to 61,800. The held out series share the persons fit's places and year,
  so the check is weaker than the 2022 authority case, and only persons are
  converted. The ingested constituency age series would also have been converted
  onto authorities, giving 273 series with 156,156 gaps, so that plan entry is
  restricted to the total. Still withheld: 1,638 ward to authority 2026-05 values
  on a route that mixes methods, 58 Welsh deprivation values, and the elections.
- **Task 41** reuses the chain columns. Step 1 has shipped through the
  converted-series stage (see the table above). A rebuilt estimate for an old
  area is the current value times `weight` over the chain, with `weight_lower`
  and `weight_upper` as its bounds where they are non-null and `complete = 0`
  marking an area to leave out, so widening what a conversion can split starts
  with measuring the missing error factors, not with new bounds.
- **Task 34** (2026-11-24): `area_change_extent` holds one row for each area
  that persists from a release to the next, written by
  `pipeline/src/storage/areaChangeExtent.ts` from the converter's own
  population step (`createRouter` and `step`), so no weight is recomputed. Each
  release is paired with the nearest later vintage one hop reaches, skipping
  same-vintage editions. An area persists into the same code, or else into the
  target that takes most of its residents where it is also that target's
  largest feeder (`successor = 'largest-share'`). Residents: `residents_lost`
  is 1 minus the population weight, `residents_gained` 1 minus the population
  target share. Land: 0 on an extent-continuity edge (same extent within the
  100 m sliver test), the measured overlap shares for areas the continuity
  check found redrawn or realigned, an `area` basis weight where one exists,
  otherwise null. `v_area_change_extent` adds `materially_changed` at 5%: no
  ONS, GSS or boundary commission numeric threshold exists (the ONS 2011 to
  2021 exact-fit lookups use categorical U, S, M and X flags, and GSS recodes
  on any statutory change), 5% clears rounding and generalisation noise, and
  the stored shares let a caller choose another. 65 pairs, 679,310 rows
  (660,232 same code, 19,078 largest share), 16,073 materially changed.
  16 releases with a later vintage have no one-hop route
  (`docs/data-gaps.md`). Adds 27.7 MB (+2.3%) to `atlas.sqlite` measured with
  `dbstat` on a copy of the 2026-11-24 build; the write takes about 33 s.
- **Task 44** (2026-11-25): `area_period_change` holds, for each quantity,
  area and pair of periods (each period with the next, and the first with the
  latest), the default value at both ends and the series each came from, on
  the latest release of each standard geography, or on the only release of a
  geography with none. The view `v_area_period_change` adds the change, the
  percentage change (null from zero and for measures that are percentages),
  the accuracy of each end and the worse of the two, and `boundary_effect`:
  the change between the values published for the same code on the releases
  each end was published on, minus the fixed-boundary change. It is given only
  where the code was published at both ends; `boundary_check` says why not
  otherwise (`code-not-published`, `value-not-published`, `modelled`,
  `not-traced`), and no published value is guessed. `series_published_counterpart`
  names what each converted series was converted from as published, and
  `area_change_span` carries task 34's residents and land shares and
  `materially_changed` for the two published versions of the code. Method
  breaks are declared in `packages/measures/src/seriesBreaks.ts` and written
  to `measure_break`; a change that crosses or touches one names it in
  `breaks`. A break is flagged, not estimated. Ranks, categories, indexes,
  intervals and measures that are already a change are left out. On a copy of
  the 2026-11-24 build: 1,454,005 rows over 389 quantities, 1,296,005 with a
  published comparison (1,029 with a non-zero boundary effect), 152,256 whose
  code was not published at one end, 5,744 modelled, 85,454 crossing a
  declared break. Adds 50.1 MB (+3.9%) to `atlas.sqlite` by `dbstat`
  (`area_period_change` 50.0 MB, the other three tables 0.13 MB); the write
  takes about 8 s, and one area and quantity reads in 3 ms. The API serves
  the rows as `changes` with `GET /v1/data/{measure}/series?on=` where the
  spec reads one quantity at its total
  (`docs/time-series-on-one-release.md`). Left: a website control on the
  history cards.
  Task 44 can join on `from_version_id` or `to_version_id`.
- **Tasks 27 and 42** (2026-11-25): every additive count is listed in
  `COUNT_DENOMINATORS` (`packages/datasets/src/declaration/countDenominators.ts`)
  as `rebuilt`, `named` (a denominator, with why the rate is not built) or
  `none` (with why no rate is meaningful), and the build fails on a count that
  is missing. Three rates are rebuilt after conversion, as `derived` series
  (`pipeline/src/storage/countRates.ts`): the claimant rate over residents aged
  16 to 64, recorded crime per 1,000 residents and public EV chargers per
  10,000 residents. Each takes the default numerator on a release and divides
  it by the sum of the default population on the same area, so a rate on a
  merged or split area is the sum of its counts over the sum of its people,
  never an average of rates. The denominator is the mid-year estimate of the
  year the period's midpoint falls in, or else the latest earlier year, never a
  later one; `rate_input` holds both sums, the denominator's dataset and year,
  `earlier_year`, and the accuracy of each input and the worse of the two,
  which is also the rate's accuracy in `v_area_period_change`. A rate ships in
  its numerator's module: `series_input` names only the numerator, and
  `rate_input.denominator_dataset_id` has no foreign key, because the
  population may be in another module. The 16 to 64
  population is summed from single years of age, finest source first, so
  Scotland and Northern Ireland come from `population-council-scotland` and
  `population-district-ni`. The IMD 2025 denominator is not a mid-year estimate
  of its year and is left out (`NOT_A_YEAR_ESTIMATE`), so 2025 rates in England
  and Wales use 2024 until `fix/population-consistency` settles the default
  population. A published rate on its own release still ranks first; a derived
  rate ranks after published and aggregated and before modelled and converted.
  On the 2026-11-24 data: 119,852 claimant rate values in 3 series, 290 crime
  and 361 EV charger values, 15,503 on an earlier year's denominator. Against
  the published claimant rate on the 2023-12 authorities, 59,918 months from
  2013: mean absolute gap 0.025 points, largest 0.22, 1,172 more than 0.05 apart
  (the published rate is rounded to 0.1). On the 2026-05 authorities the
  rebuilt rate replaces the converted one in the default view, within 0.22 of
  it. Adds 8.7 MB to `atlas.sqlite` by `dbstat` (`rate_input` 6.5 MB, 120,503
  observations 2.2 MB) and about 21 s to the atlas stage, including the second
  write of the default view. The two new rate measures are in the
  `measure` table and the statistics vocabulary, and `schemaDocs` describes
  `rate_input`. The data catalogue and `/v1/measures` are built from dataset
  observation artifacts, not from `atlas.sqlite`, so they do not list the
  rebuilt rates yet. Left: catalogue and API entries for the rebuilt rates,
  website cards, the `named` counts, the claimant rate on the
  2022-12 and 2024-05 authorities (their population has no single years of
  age) and crime on community safety partnerships (no population on that
  geography).

## Licence table coverage

`v_source_terms` and `v_election_terms` give the licence flags per source and
per election. They once isolated the CC BY-SA 2016–2019 local elections,
which now come from Democracy Club under CC BY 4.0.

Source licence tables cover boundary releases and identify population and
postcode atom inputs for crosswalks and added weight bases. A customer-specific
copy can be created with `pnpm delivery:create`; its `delivery_licence` row
records the supplied customer, order, release and terms independently of the
source licences.
