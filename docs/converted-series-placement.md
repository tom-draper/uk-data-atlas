# Where converted series live

Decision record for roadmap tasks 17 and 19 in
[database-roadmap.md](database-roadmap.md). Measured on 2026-11-30 against a
full local build at schema version 8 (`atlas.sqlite` 1,397,444,608 bytes). No
data was moved.

**Decision (approved 2026-11-30): keep converted series in `atlas.sqlite` on
purpose (option a).** Splitting them out saves 2 to 8% of the serving file. It slows
the one endpoint that reads them, and needs a second file that has to be
published, hashed and swapped in step with the first. That works against the
priority, which is republishing a corrected build quickly. Revisit this when
the conditions under [When to revisit](#when-to-revisit) are met.

## What is stored

`observation` is `WITHOUT ROWID` with primary key
`(series_id, area_version_id, period_id)` and no secondary index, so its bytes
are the table's bytes: 473,518,080.

| Method    | Series |       Rows | Share of rows |
| --------- | -----: | ---------: | ------------: |
| published |  4,454 | 18,259,363 |         77.7% |
| converted |  7,134 |  5,025,320 |         21.4% |
| derived   |      6 |    120,503 |          0.5% |
| modelled  |    183 |     32,747 |          0.1% |

Converted rows take about 108 MB of `observation` (473.5 MB before the split,
365.4 MB after moving them all out). The 5.77M rows on Scottish 2022 data zones
(`dataZone:2022-sc-bfc`) are **published**, not converted.

Converted rows by target release:

| Target release                                            |  Rows | Of which population |
| --------------------------------------------------------- | ----: | ------------------: |
| `ward:2026-05-uk-bgc`                                     | 1.81M |                715k |
| `localAuthority:2026-05-uk-bgc`                           | 1.65M |               1.02M |
| Older ward, authority and constituency releases (task 41) | 1.36M |                 all |
| `constituency:2024-07-uk-bgc`                             |  169k |                   – |
| `lsoa:2021-12-ew-bgc-v5`                                  |   34k |                   – |
| `country:2025-12-uk-bgc`                                  |    2k |                   – |

The largest groups are `population-lsoa` on 2026 wards (1.27M rows),
`population` on 2026 wards (609k), `population-uk` on 2026 authorities (460k)
and `population-council-scotland` on 2026 authorities (400k). The population
family accounts for 3.16M of the 5.03M rows. By rule, `sum` exact accounts for
4.55M rows, `sum` weighted for 122k, `carry` for 327k and `rebuild` for 31k.

The side tables are small next to that. `series_gap` (3.6 MB, 241k rows),
`series_estimate` (81k rows) and `series_crosswalk` (39k rows) hold only
converted series. `series_coverage`, `series_source` and `area_period_change`
mix converted and published rows. Of the 1.45M rows in `area_period_change`
(32 MB), 523k involve converted values.

## Who reads them

| Reader                                                                                       | Converted rows? | How                                                                                                                                    |
| -------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| API `GET /v1/data/{measure}/series?place=…&on=…`                                             | Yes             | `services/api/src/data/releaseSeries.ts` → `readReleaseSeries` in `packages/measures/src/releaseSeries.ts`, the only runtime reader    |
| MCP series tool                                                                              | Yes             | Calls the same API endpoint with `on`                                                                                                  |
| Place trends on atlas pages                                                                  | Yes, at build   | `pipeline/src/places/buildPlaceTrends.ts` calls `readReleaseSeries` during `build-atlas-pages`; the website reads the result, not rows |
| `v_observation_default` and other views                                                      | Yes             | No runtime caller; they serve people who download the file or buy modules                                                              |
| Website map and cards, observation artifacts, declared payloads, bulk exports, map resources | No              | Read published rows only                                                                                                               |
| Module build                                                                                 | Yes             | `pipeline/src/modules/moduleTables.ts` puts each converted series in its dataset's module, reading from `atlas.sqlite`                 |

**How often:** not measured. No request logs were available locally. The API
records daily counts when `ATLAS_USAGE_DIR` is set, and
`pnpm --dir services/api usage:report --days 30` on the server would show how
many requests use `on=`. That count should be taken before reopening this
decision. Neither the website nor any page in it sends `on=`, so the only
callers are direct API users and agents using MCP.

## What already exists

- **Modules** are built from `atlas.sqlite` (`buildModules.ts` attaches it as
  `src`). `LICENSED_ROW_TABLES` already splits rows by a predicate into a
  separate module (the removed `politics-sharealike` used it), which is the
  precedent for a converted-rows module.
- **The servers read one database file per path.** `openReadOnlyDatabase`
  (`packages/atlas-db/src/readOnlyDatabase.ts`) opens `atlas.sqlite`
  read-only and reopens it when its identity (`dev`, `ino`, `size`, `mtime`)
  changes. It has no `ATTACH` support. A second file would need its own
  identity check, and the two would have to flip together because they share
  series and area ids.
- **Deploy** (`deploy/README.md`, "What the servers read"): `atlas.sqlite` and
  `atlas-build.sqlite` are read by the API and website, and
  `atlas-release.json` pins their hashes. A new file would join that list and
  the hash list. Task 53 (copy locally built files into a new versioned
  directory and switch in one step) is still open.
- **Attaching works read-only.** On a `readOnly` `node:sqlite` connection,
  `ATTACH` followed by
  `CREATE TEMP VIEW observation AS SELECT * FROM main.observation UNION ALL SELECT * FROM conv.observation`
  works, and unqualified queries see the union. But views stored in the main
  schema (`v_observation`, `v_observation_default` and the rest) still bind to
  `main.observation`: a query that returned 330 rows on the original returned
  0 on the split copy. Each such view would need a temp copy or a rewrite.

## Options compared

Each split was made on a scratch copy. Rows were copied into a new file with
the same `observation` schema, deleted from the copy of `atlas.sqlite`, and
both files were vacuumed (about 5 to 8 s each). Option (b) moved the 122
population series on older releases. An alternative (b) that moved the whole
population family (3.16M rows) would save about 66 MB by proportion. This was
not measured.

| Option                            | Serving file  | Change            | Second file |
| --------------------------------- | ------------- | ----------------- | ----------- |
| (a) keep everything               | 1,397,444,608 | –                 | –           |
| (b) move older-release population | 1,372,532,736 | −24.9 MB (−1.8%)  | 30.0 MB     |
| (c) move all converted series     | 1,292,894,208 | −104.6 MB (−7.5%) | 109.7 MB    |

The files the servers read add up to about 4 GB, so (c) shrinks what a
republish copies by about 2.6%, and (b) by about 0.6%. It does so only when
the converted file is unchanged and can be skipped.

### Query cost

The endpoint was timed in process through the API's router (`route()` from
`services/api/tests/boundRoute.ts`). The database opener was swapped for one
that opens the split copy, attaches the module and creates the temp union
view. All three variants went through the same wrapper. Each line is 200
different areas after one warm-up request, mean in ms over two runs that
agreed within 3%. Only 20 of the 200 authorities on the 2019 release returned
a value. On `ward:2022-12-uk-bgc`, population requests returned no values for
the 200 wards tried. With `datasetId=population-lsoa` they returned 404, and
the 404 suggested the same URL. So older releases are covered by the statement
timings below.

| Request (`/v1/data/{measure}/series?…&on=…`)          | (a) keep | (b) history out | (c) all out |
| ----------------------------------------------------- | -------: | --------------: | ----------: |
| population on `ward:2026-05-uk-bgc`                   |      8.3 |             9.1 |         9.2 |
| population on `localAuthority:2026-05-uk-bgc`         |     11.4 |            13.0 |        13.1 |
| population on `localAuthority:2019-12-uk-bgc`         |      5.6 |             5.7 |         5.7 |
| effective-votes on `ward:2026-05-uk-bgc`              |      3.4 |             3.7 |         3.7 |
| band-d-council-tax on `localAuthority:2026-05-uk-bgc` |     0.48 |            0.49 |        0.50 |

The statements that `readReleaseSeries` sends, timed directly on 2,000 areas:

| Statement                                         | Series                        |    (a) |  (b) / (c) |
| ------------------------------------------------- | ----------------------------- | -----: | ---------: |
| Point lookup by series and area                   | converted, older ward release | 5.1 µs |     8.0 µs |
| Point lookup by series and area                   | converted, 2026 wards         | 5.1 µs | 8.1–8.5 µs |
| Point lookup by series and area                   | published ward series         | 7.7 µs |    10.2 µs |
| `SELECT DISTINCT period_id … WHERE series_id = ?` | converted, 2026 wards         | 3.1 ms |     7.0 ms |
| `SELECT DISTINCT period_id … WHERE series_id = ?` | published ward series         | 6.9 ms |    15.1 ms |

Through a union view, every read pays for both branches. That includes
published series and option (b), where the rows being read never moved.
Requests were 2 to 15% slower. The `DISTINCT` scan doubled, though the API
caches its result per database generation. A reader that picks
`conv.observation` by name for converted series, and `main.observation` for
the rest, would avoid most of this cost. But that adds a branch to every
statement in `releaseSeries.ts`, which is more code than the view.

### Code and operations

| Work needed                                                                                                                     | (a) | (b)  | (c) |
| ------------------------------------------------------------------------------------------------------------------------------- | :-: | :--: | :-: |
| `ATTACH` and a second identity check in `openReadOnlyDatabase`, so both files flip together                                     |  –  | yes  | yes |
| Temp copies or rewrites of the views that read `observation` (`v_observation`, `v_observation_default`, …)                      |  –  | yes  | yes |
| `buildPlaceTrends` and other build-time readers attach the module                                                               |  –  | yes  | yes |
| `buildModules` reads converted rows from two sources                                                                            |  –  | yes  | yes |
| `atlas-release.json` hashes the second file, and task 53 copies and switches it                                                 |  –  | yes  | yes |
| Deciding where `series_coverage`, `series_source`, `area_period_change` and `series_preference` live, since they mix both kinds |  –  | some | yes |
| `assemble-atlas` writes converted rows to a second file                                                                         |  –  | yes  | yes |

### Fit with fast republishing

Fast republishing is the priority, ahead of size. Option (a) is one file, one
hash and one rename, and the reader already reopens a replaced file. Options
(b) and (c) need two files that share ids to change at the same moment. A
connection that reopens `atlas.sqlite` but still has the old module attached
would mix two builds. Task 53's versioned directory would make the switch
atomic, but each connection would still have to reattach.

The saving on the copy is also small and uncertain. Converted values are
derived from published ones and from crosswalks, both of which live in
`atlas.sqlite`. So a correction to a source, a crosswalk or a conversion rule
almost always changes both files. The build already caches converted series as
their own component (`data/build/converted-series/`, 135 MB), so a rebuild
reruns the conversion only when its inputs change. Moving the rows out would
not make that faster.

## When to revisit

- The usage report shows `on=` is a large share of requests, or that it is
  almost never used. Either one changes the cost or the value of keeping these
  rows hot.
- Task 41's remaining steps put population on every release for every year,
  and converted rows grow well past published ones. A useful line to watch is
  converted bytes above about 40% of `observation`.
- Task 53 lands, and timing shows that copying `atlas.sqlite` is the slow part
  of a republish.

If the rows do move, move the bulk population series on older releases first
(option b). Read them by schema name rather than through a union view, so
published reads keep their present cost.
