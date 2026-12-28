# Data organisation

How datasets are grouped across the whole project: source files, build
output, code, website, docs, API and the published database. One taxonomy,
defined once, used everywhere. This note supersedes the module section in
`docs/dataset-declarations.md`; that note covers the declaration shape
and what is still described outside it.

Written 2026-11-10 from a survey of the repo at `a1cd196b7`.

## Problem

Datasets are grouped by at least seven separate vocabularies that have
drifted apart:

| Layer                                                    | Groups used                                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `data/source/`                                           | economics, demographics, telecoms, deprivation, housing, geography, lookups, boundaries, ... |
| `dataset.module` (statistics declarations)               | economy, population, infrastructure, housing, crime, deprivation, ...                        |
| Website chart groups (was `lib/datasets/chartGroups.ts`) | Economics, Demographics, Telecoms, General Election, Local Election, Brexit, ...             |
| `components/`                                            | economics, demographics, telecoms, elections, ...                                            |
| Docs and `/datasets` topics (were hand-kept lists)       | people, work, connectivity, people-and-places, work-and-economy, councils, ... (now deleted) |
| `meta.json` `topics` (replaced by `dataset`, task 11)    | Free text                                                                                    |
| `packages/measures/src/statisticsDatasets/`              | By shape (census, people, services), not topic (only five leftovers remain)                  |

Examples of the drift:

- Misfiled sources: `education/housing-affordability`, `economics/housing/*`
  (house prices, net additional dwellings), `economics/crime`,
  `economics/homelessness`, `economics/child-poverty`, `economics/fuel-poverty`.
- The website Economics group has 19 cards, including 7 housing datasets,
  crime, child poverty and fuel poverty.
- Source folder names differ from dataset ids: `road-safety` builds
  `road-collisions`, `ks4-performance` builds `school-performance`,
  `pupil-attendance` builds `pupil-absence`, `telecoms/mobile` builds
  `mobile-coverage`, `referendum` builds `brexit`, `energy-consumption` builds
  `electricity-consumption` and `gas-consumption`, `council-tax-stock` builds
  `council-tax`, `nhs-waiting-times` builds `nhs-waiting`,
  `public-health-outcomes-framework` builds `public-health`.
- Dataset ids that encode a geography or history. Task 15 merged
  `regional-gdp-itl1/2/3` into `regional-gdp` and
  `school-performance-constituency` into `school-performance` (their old ids
  are API aliases, see "Merged datasets"). Kept separate by decision, with reasons there:
  `brexit-constituency`, `population-constituency`, `population-uk`,
  `life-expectancy-series`, `historical-general-election`.
- Source nesting depth varies: `politics/elections/local-elections/...`,
  `demographics/population/census-2021-lsoa`, `economics/housing/mean-price-by-ward`.
- Unused sources: seven in `health/` (childhood-vaccination-cover,
  english-prescribing-dataset, gp-appointments, gp-registered-patients,
  hospital-admitted-care, ons-deaths-by-area, primary-care-workforce) and `economics/household-economic-activity`.
  The task 3 test found six more. All 14 are now staged (see "Staged sources").
- Build output is flat: 58 files in `data/build/datasets/`, 937 in
  `data/build/artifacts/exports/`.

## Hierarchy

**Theme → topic → dataset → measure**, for finding and filing data.
**Modules**, for downloading it, are a separate layer built from topics.

- A **theme** is a broad subject area. Closed list of about ten that should
  rarely change. It is the top-level folder everywhere, a website panel
  section and a docs section.
- A **topic** is a subject within a theme. Open list, registered with a label
  and description. Expect 3 to 15 per theme. It is the second-level folder.
- A **dataset** is one declaration (`dataset.ts`) with one stable kebab-case
  id. It has exactly one primary topic and may list `related` topics.
- A **measure** is a published series within a dataset.
- A **source** is one publisher release (raw files plus `meta.json`). It is
  provenance, and lives inside the dataset that reads it.
- A **module** is a download unit: a named set of topics. By default there is
  one module per theme, split along topic lines when it gets too big or a part
  has a different licence. Modules never appear in folder paths.

Navigation and packaging are kept apart because they change for different
reasons. Navigation must stay broad and stable so people learn it once.
Packaging follows size, licence and what customers buy, and will change. If
folder paths followed modules, every repackaging would move files and break
links.

This scales: 10 themes × 10 topics × 5 datasets is 500 datasets with no
folder holding more than about 15 entries.

## Themes and topics

Themes follow the ONS taxonomy loosely, so classification has precedent and
people used to ONS or GOV.UK find things where they expect. The registry in
`packages/datasets/src/declaration/` is the only place theme and topic ids,
labels, descriptions and display order are defined.

Foundation data is not a theme. It is always (`core`) or optionally
(`boundaries`, `postcodes`) downloaded:

| id           | Contents                                                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`       | Areas, releases, crosswalks, lookups, named places, the catalogue of every module, denominators (population totals, households, dwellings, land area). Always included. |
| `boundaries` | Boundary geometry (GeoParquet). Large.                                                                                                                                  |
| `postcodes`  | Postcode lookups (ONSPD). Large.                                                                                                                                        |

Themes, with initial topics and where today's datasets go:

| Theme            | Label                   | Topics (datasets)                                                                                                                                                                                                                             |
| ---------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `population`     | People and population   | `population-estimates` (population), `ethnicity-and-identity` (ethnicity). Later: migration, households.                                                                                                                                      |
| `economy`        | Economy and work        | `labour-market` (claimant-count, claimant-count-history, unemployment, jobs), `earnings-and-income` (income, workplace-income), `business` (business-activity), `economic-output` (regional-gdp), `public-finance` (local-government-finance) |
| `housing`        | Housing                 | `prices-and-affordability` (house-price, housing-affordability), `housing-stock` (housing-tenure, council-tax, net-additional-dwellings), `planning` (planning-applications), `homelessness` (homelessness)                                   |
| `health`         | Health and care         | `health-status` (general-health, public-health), `life-expectancy` (life-expectancy), `nhs-services` (nhs-waiting; later GP, hospital, prescribing), `social-care` (adult-social-care-activity, adult-social-care-outcomes)                   |
| `education`      | Education               | `schools` (school-performance, pupil-absence), `qualifications` (qualification)                                                                                                                                                               |
| `society`        | Society and communities | `deprivation` (imd, wimd, simd, nimdm), `poverty` (child-poverty, fuel-poverty), `crime-and-justice` (crime)                                                                                                                                  |
| `politics`       | Elections and democracy | `general-elections` (general-election), `local-elections` (local-election), `referendums` (brexit)                                                                                                                                            |
| `environment`    | Environment and energy  | `air-quality`, `emissions` (ghg-emissions), `energy` (electricity-consumption, gas-consumption), `waste`. Later: flood risk.                                                                                                                  |
| `transport`      | Transport               | `commuting` (travel-to-work), `vehicles` (car-availability, electric-vehicle-chargers), `road-safety` (road-collisions)                                                                                                                       |
| `infrastructure` | Infrastructure          | `digital-connectivity` (broadband, mobile-coverage). Later: utilities.                                                                                                                                                                        |

`land-area` and population totals also feed `core` as denominators. A dataset
flags those measures `denominator: true` and the assembler copies them into
core, so no module depends on another.

Changes from today's `DATASET_MODULES`: `deprivation` and `crime` become
topics under `society`; telecoms becomes a topic under `infrastructure`; the
old `core` splits into `core`, `boundaries` and `postcodes`; politics
sub-sections become ordinary topics.

## Classification rules

1. File by what is measured, not by publisher or collection method. Census
   is not a topic: census tenure is housing, census health is health.
2. One primary topic per dataset, which decides its folder. Cross-list with
   `related` topics; the website and docs show the dataset in both places.
3. Composite measures go where people look for them: IMD is
   `society/deprivation`, even though it has health and education domains.
4. No `misc`, `other` or `general` topics. If nothing fits, add a topic.
5. A new topic needs a label, a description and either two datasets or a
   planned second. Until then, use the nearest existing topic.
6. Themes change only by product decision. A topic rename is a `git mv`, a
   registry change and a passing test. After early access, keep aliases.
7. Extend a dataset rather than adding one when it is the same publisher
   series, unit of observation and cadence. Geography and period are
   dimensions, never a reason for a new dataset.

## Naming

- Theme, topic, dataset and module ids are kebab-case and globally unique.
- Dataset ids are not namespaced by path, so moving a dataset to another
  topic never changes its id, its API URL or its SQLite slug.
- A source folder is named after its dataset.
- No geography or year in a dataset id.
- Use an index's official short name only when it is the common name (`imd`,
  `simd`), and give the full name as its label.

## Layout

Theme and topic are in the path wherever people browse. A test asserts that
each path matches the declared topic and theme.

```
data/source/
  core/{lookups,places,land-area,...}/
  boundaries/<geography>/
  postcodes/onspd/
  <theme>/<topic>/<dataset>/meta.json
  <theme>/<topic>/<dataset>/<part>/   when a dataset reads several releases
  _staging/<name>/                    sources not yet built

packages/datasets/src/<theme>/<topic>/<dataset>/{dataset.ts,loader.ts,types.ts}
components/datasets/<theme>/<topic>/<dataset>/   custom charts only
```

Code never hard-codes these paths. Every source folder is named once, in the
`SOURCES` table in `packages/datasets/src/declaration/sources.ts`, as a topic
and a folder. Loaders, pipeline stages and config files ask for a folder by
name (`sourceDir("census-2021-ts001")`, or `sourceInput("name/file")` in
config), and the theme comes from the topic. Moving a source is a change to
that table and a move of the folder. A test fails on any literal path to a
source folder in code.

Task 5 moved `data/source` to this layout and task 6 named each folder for the
dataset id it serves. Sources no dataset reads sit in `_staging/` (see
"Staged sources").

Task 7 moved the declarations into `packages/datasets/src/<theme>/<topic>/<dataset>/`.
Every dataset is declared; `docs/dataset-declarations.md` describes the
declaration and lists what is still described outside it. Each dataset's
source parsers and aggregators now sit beside its declaration, and code shared
by a topic or a theme sits as files at that level (`environment/energy/`,
`politics/parties.ts`). `src/data/` keeps only code shared across themes:
boundaries, the catalogue, the gazetteer, census districts, local authority
reorganisations, spreadsheet readers and the generic loaders. Types have not
moved yet.

Task 8 moved the custom charts into
`components/datasets/<theme>/<topic>/<dataset>/`. Code shared by a topic or a
theme sits as files at that level (`society/deprivation/`,
`politics/PartyVotes.tsx`). A test checks each folder against the registry.
The `lib/datasets/<camelCase>.ts` files stay: a declaration's `display` block
cannot yet express their card, `calculateStats`, map value or legend, and only
claimant count, broadband and mobile coverage (which already have no file)
use it.

Task 9 made the docs, `/datasets` and `llms.txt` read the registry. Docs have
a page per theme (`/docs/v1/datasets/<theme>`), topic
(`/docs/v1/datasets/<theme>/<topic>`) and dataset
(`/docs/v1/datasets/<theme>/<topic>/<dataset>`). The 16 registry datasets the
API does not serve get a page without API sections. The old
`/docs/v1/data/<slug>` and `/docs/v1/datasets/<slug>` pages redirect to the
page that replaced them (`lib/docs/legacyDataPages.ts`), except
`/docs/v1/datasets/population`, which is now the population theme. No
`THIN_TOPIC_ALLOWLIST` entry is fixed by this task.

Task 10 added `theme`, `topic` and `module` to API datasets and measures
(listings and detail), `theme`, `topic` and `module` filters on
`GET /v1/datasets` and `GET /v1/measures`, `GET /v1/themes` and
`GET /v1/modules`. All three values come from the registry
(`@uk-data-atlas/datasets/registry`), so `atlas.sqlite` and the pipeline are
unchanged. `dataset.module` in SQLite is derived the same way, by
`moduleOfTopic`. An unknown filter value is a 400 with
`code: unknown_filter_value`. Datasets the registry does not file (a few test
fixtures) omit the three fields, and the one catalogue id the registry spells
differently (`school-performance-disadvantage`) is mapped in
`services/api/src/catalogue/datasetTaxonomy.ts`. `/v1/modules` lists only what
the registry knows, plus the foundation parts with no datasets; task 12 added
the manifest fields.

Task 11 replaced `meta.json` `topics` with `dataset`. The schema is a zod
schema in `packages/datasets/src/data/catalog/meta.ts` (`parseDatasetMeta`),
strict, so an unknown field such as `topics` is an error. A source of `kind`
`dataset` (the default) must name a registered dataset. The other kinds feed no
dataset and must not name one: `boundary`, `lookup`, `postcode-directory`, and
two added here, `support` (crosswalk weight sources in `core/`) and `staged`
(everything in `_staging/`). A folder that feeds several datasets names the one
it is named for, or the first of its group (`energy-consumption` names
`electricity-consumption`); the
full lists stay in `packages/datasets/src/declaration/sourceDatasets.ts`. The raw sources are not in
git, so `scripts/migrations/source-meta.mjs` (run by `pnpm data:download`, or by
hand with `--dry-run` first) adds `dataset` or `kind`, drops `topics` and
refreshes the release marker. The pipeline writers no longer emit `topics`.
`tests/built/data/sourceFolders.test.ts` now validates every `meta.json`,
including boundaries, lookups and postcodes. The free-text topics are gone, and
the registry already holds each dataset's theme and topic. No allowlist entry
named this task.

Task 12 added module manifests and the `data/dist/` generator. A manifest is
built by `buildModuleManifests` in `packages/datasets/src/declaration/modules.ts`
from the registry (themes, topics, datasets, `moduleOfDataset`) and the licence
names recorded for each dataset, so a split such as task 16's is one entry in
`SPLIT_MODULE_DEFINITIONS` (`packages/datasets/src/declaration/taxonomy.ts`).
It carries the id, label, description, themes, topics,
datasets, resolved licences, a `licenceConflict`, the core compatibility key
(`atlas-core-3`, bumped when a change to core breaks modules built before it),
the manifest `schemaVersion`, and a `build` block whose size and file checksums
are null until task 13 fills them. Licences resolve to ids (`ogl-3.0`,
`open-parliament`, `cc-by-4.0`) from the `meta.json` licence name; a name
that matches none fails `pnpm data:dist`. No module is flagged today: the 2016
to 2019 local elections, once CC BY-SA 3.0, now come from Democracy Club under
CC BY 4.0. The flag is a warning, not a split. `pnpm data:dist [--release
<name>]` reads `data/source` and writes `data/dist/uk-data-atlas-<release>/`
(gitignored): the top-level `README.md`, `catalogue.json`, `licences.json` and
`CHANGELOG.md`, a `README.md` per module and `sqlite/atlas-<module>.manifest.json`.
A module's READMEs say the database is not built, and show no size, until
`pnpm data:dist` finds a build for it. `GET /v1/modules` serves the same
manifests, with licences read from the catalogue, so the API and the dist tree
cannot drift; the fields were added without changing existing ones.

Task 13 added the module builds and the assembler (roadmap tasks 19 to 23).
`atlas.sqlite` is unchanged. The `build-modules` stage
(`node pipeline/build-data.mjs --only build-modules`, after `assemble-atlas`)
splits it into `data/build/modules/`:

- `sqlite/atlas-core.sqlite`: the foundation tables (releases, areas,
  crosswalks, measures, dimensions, periods, sources, the catalogue), the
  `module` and `module_dataset` tables that list every module including ones
  not installed, `core_denominator` (population, households, usual residents
  and area, totals only) and the views over core tables.
- `sqlite/atlas-<module>.sqlite`: one per module. A theme module holds its
  datasets, series, observations and the metadata bound to them
  (`series_input`, `series_gap`, `series_not_carried`, `series_estimate`,
  `series_conversion`, `series_crosswalk`, `conversion_skip`,
  `area_relationship`, `dataset_coverage_gap`, area keys and names, elections
  and their licences). The `not_carried_set`
  sets those rows name are in core, since series of several modules share
  them.
  `postcodes` holds the `postcode*` tables and the postcode payloads. Rows point
  at core by the stable ids from `pipeline/ids`, which core assigns. A module
  that points at another module's series fails the build, and so does a core
  table with a foreign key to a module's table.
- `<module>/parquet/<table>.parquet`: the same tables as ZSTD Parquet, written
  with DuckDB, and `duckdb-views.sql`, which creates one view per table over
  these files.
- `build.json`, which `pnpm data:dist --release <name>` reads to link the files
  into the release tree, fill each manifest's size, files and SHA-256 and
  regenerate the READMEs.

A release holds each database compressed, as `sqlite/atlas-<module>.sqlite.zst`;
the plain files stay in `data/build/modules/`. `pnpm data:dist` compresses them
at zstd level 19, which brings all modules from about 1,900 MB to 350 MB and takes
a few minutes. The results are kept in `.cache/module-downloads/` by the
SHA-256 of the plain file, so only a database that changed is compressed again.
In a manifest, `path`, `bytes` and `sha256` describe the compressed file and
`unpacked` gives the size and SHA-256 of the plain one; `build.bytes` is the
unpacked size. `data/build/module-downloads.json` records the compressed sizes
for the download page, which shows plain sizes when the record does not cover the
current build. The Parquet files are already compressed inside.

Views over module tables are stored in core's `module_view` table (SQL, order,
and the tables each needs) because a view in an attached database cannot read
another database. The assembler creates a view only when its tables are present.

`pnpm data:assemble --from <release dir> --modules a,b --out <file>
[--allow-licence-conflict]` builds one self-contained SQLite file: core plus the
chosen modules, with `module.installed` set, the module hashes and licences in
`meta`, and `PRAGMA foreign_key_check` clean. SQLite attaches at most 10
databases and has no foreign keys across files, so the modules are copied into
one file, not attached. It refuses a module that is not built, whose manifest or
database names a different core compatibility key, or whose manifest carries a
licence conflict (`politics`) unless the flag is given. Modules are applied in id
order and the file is vacuumed, so the same inputs give the same bytes whatever
order the modules are named in. It reads `.sqlite.zst` files as they are,
unpacking them into a temporary folder beside the output, and prefers a plain
`.sqlite` when both are there.

Where the two documents differ, the roadmap's technical detail won:

- The roadmap ships Parquet as one folder per module with a DuckDB views file.
  The organisation doc files per-measure Parquet beside each dataset under
  `<theme>/<topic>/<dataset>/`. Only the module folders exist; dataset folders
  stay with the later dataset folder work.
- The roadmap lists `demographics` and `deprivation` modules and merges
  environment, transport, infrastructure and crime. The registry's modules (task 12) are the ones built, with the two splits of task 16.
- The `boundaries` module is not built, since it needs GeoParquet.
- `denominator: true` is not yet in the declarations, so the denominators in
  core are a fixed list of measures in `pipeline/src/modules/moduleTables.ts`.

### Naming

A folder is named for a dataset it feeds, and `SOURCES` derives it: a source's
key is its folder name, so only a part needs a folder written out
(`house-price/mean-price-by-ward`, `general-election/2010`). Dataset ids are
stable and public, so a rename changes the folder and its `meta.json` id, never
the dataset. `packages/datasets/src/declaration/sourceDatasets.ts` lists every folder with the
datasets it feeds. A folder not named for a dataset carries a reason there:

- `environment/energy/energy-consumption` feeds `electricity-consumption` and
  `gas-consumption` from one download. Splitting it into two folders would need
  the download split too, so it stays.
- `education/schools/school-performance-constituency` feeds `school-performance`.
  It is the constituency half of that dataset, a separate file bundle from the
  local authority one, and the raw sources are not in git, so it keeps its
  folder.
- `core/` and `_staging/` folders are foundation data and unbuilt sources, so
  the rule does not apply to them.

The census tables `ts037` and `ts054` feed two datasets each (the census table
and a derived one, `general-health`, `housing-tenure`). They are named for the
census table, `census-2021-ts037`. The dataset renames may move
`ts054` under `housing-tenure/census-2021`.

### Moving an existing checkout

`data/source/` is not in git; `pnpm data:download` syncs it from a GitHub
Release. The release assets are still in the old layout until a new release is
published, so both routes below end in the final layout and neither needs the
release to change. A checkout in the old layout or the task 5 layout reaches the
same place.

- `node scripts/migrations/source-layout.mjs` moves an existing `data/source` in
  place, sets the `id` in each renamed folder's `meta.json` to the folder name,
  rewrites `.source-release.json` to match, and is safe to run again.
  `--dry-run` lists what it would do. It reports conflicts and stray files and
  leaves them alone.
- `pnpm data:download` runs the same migration first, and again on a freshly
  extracted old-layout release, so a checkout on either layout ends up correct.
- Verified archives are kept by SHA-256 in `.cache/data-source-archives`.
  A restore checks the size and hash again before extracting each archive.
  Set `DATA_SOURCE_ARCHIVE_CACHE_DIR` to share the archives between checkouts
  or store them on another disk. The cache can be deleted to reclaim space.
  Downloads overlap by default with `DATA_DOWNLOAD_JOBS=2`. Set it to `1`
  for one download at a time. `--force` fetches the archives again, while
  `--replace` can restore the pinned sources from verified cached archives.
- On another machine or the server: pull this branch, then run
  `node scripts/migrations/source-layout.mjs --dry-run` and, if it lists only
  moves, run it again without `--dry-run`. Run `pnpm data:download` afterwards
  to check nothing reports as edited. The script does nothing on a machine
  already in the final layout.
- `scripts/serve-os-open-roads.mjs` expects its manually downloaded tiles at
  `data/source/transport/os-open-roads/`. They are not a dataset source and the
  migration does not touch them.

`meta.json` replaces free-text `topics` with `dataset`, validated against a
schema. Theme and topic come from the declaration, not repeated here.

## Modules

A module manifest names its id, label, topics, licence and compatible core
versions. Defaults:

- One module per theme, with the theme's id.
- Split when a module's SQLite passes about 500 MB, or when a part has a
  different licence. The first split (task 16) is `population-detail` out of
  `population`; see "Module sizes and splits". A `politics-sharealike` add-on
  split from `politics` was removed when its rows moved to an open source.
- Small modules can be sold together as bundles; a bundle is a list of
  modules, not a new grouping.

Module ids are published and stable, but which topics a module holds can
change between releases, recorded in the changelog.

## Module sizes and splits

`pnpm data:sizes` prints rows and bytes per module from a module build
(`data/build/modules/build.json`, written by `pnpm data:build`). Add
`--before-splits` to fold each split back into the module it came from. It reads
the build and writes nothing, so the same build gives the same report. Built
files stay out of git.

Measured on a local build of `atlas.sqlite`. Two modules are missing from
the table, `economy` and `education`: the checkout's `atlas.sqlite` predates the
`regional-gdp` and `school-performance` merges (task 15), so run `pnpm data:sizes`
after a fresh `pnpm data:build` for them. Neither is touched by the splits. The table predates the removal of
`politics-sharealike`, whose rows are now in `politics`.

| Module                | Datasets | Observations |  All rows |  SQLite | Parquet |   Total |
| --------------------- | -------: | -----------: | --------: | ------: | ------: | ------: |
| `postcodes`           |        0 |            0 | 2,747,250 |  256 MB |  106 MB |  361 MB |
| `core`                |        0 |            0 | 5,364,854 |  241 MB | 24.3 MB |  265 MB |
| `population-detail`   |        6 |    7,019,351 | 7,251,755 |  138 MB | 10.9 MB |  149 MB |
| `housing`             |        8 |    1,151,548 | 1,160,211 | 22.6 MB |  2.4 MB | 25.0 MB |
| `politics`            |        5 |      384,749 |   503,020 | 12.5 MB |  1.7 MB | 14.2 MB |
| `health`              |        8 |      495,737 |   496,515 |  9.8 MB |  975 KB | 10.8 MB |
| `environment`         |        6 |      219,932 |   220,442 |  5.7 MB |  955 KB |  6.6 MB |
| `transport`           |        4 |      228,227 |   231,121 |  4.2 MB |  247 KB |  4.5 MB |
| `politics-sharealike` |        1 |       64,603 |    86,013 |  2.4 MB |  298 KB |  2.7 MB |
| `population`          |        2 |        8,227 |     8,516 |  304 KB | 60.6 KB |  365 KB |
| `infrastructure`      |        2 |        7,942 |     8,098 |  304 KB | 30.9 KB |  335 KB |
| `society`             |        7 |            0 |         0 |  112 KB |  2.9 KB |  115 KB |

No module passes the 500 MB mark (the biggest are `postcodes` and `core`, which
are foundation parts). The splits are for the shape of the data and for
licensing, not for a size limit:

- **`population` was one module with two kinds of use.** Six datasets carried
  almost all of it: 7.0 million observations, 99.8% of the module. A user who
  wants national and local population totals, or the ward and constituency
  figures, now downloads `population` (365 KB) and leaves the 149 MB of detail
  behind.
- **`politics` mixed two licences.** The local elections from 2016 to 2019 were
  CC BY-SA 3.0 and the rest Open Parliament Licence or OGL. They now come from
  Democracy Club under CC BY 4.0, so the add-on was removed.

| Module       | Before (one module)                        | After                                                                   |
| ------------ | ------------------------------------------ | ----------------------------------------------------------------------- |
| `population` | 149 MB, 7,027,578 observations, 8 datasets | `population` 365 KB, 2 datasets; `population-detail` 149 MB, 6 datasets |
| `politics`   | 16.9 MB, 449,352 observations, 5 datasets  | `politics` 14.2 MB; `politics-sharealike` 2.7 MB (rows of 1 dataset)    |

"Before" is the two parts added together (SQLite plus Parquet), so it is close to
what one file would be rather than a separate measurement. Row counts are exact:
the parts sum to what `atlas.sqlite` holds, and a test checks it. The
`politics` row is historical.

### `population-detail`

A split by dataset. It holds `population` (population by single year of age
and sex), `population-uk` (local authority), and the Census 2021 small-area
tables `census-2021-ts001`, `census-2021-ts003`, `census-2021-ts007a` and
`census-2021-ts021`. `population` keeps `population-constituency` and
`ethnicity`. Topics are unchanged, so the website's theme and topic sections
and the dataset pages do not move. The `module` field of those six datasets
changes from `population` to `population-detail` (breaking, in the API
changelog). It needs nothing but core.

The small-area mid-year totals added since (`population-lsoa`,
`population-data-zone-scotland` and `population-data-zone-ni`, task 41) went
straight into `population-detail`. They hold 618,016 published values on
47,000 small areas, too many for the light `population` module, and the
measured table above predates them.

### `politics-sharealike` (removed)

An add-on, not a home for datasets, removed once the 2016 to 2019 local
elections moved to Democracy Club under CC BY 4.0. The add-on machinery
(`licensed-rows` splits, `addOns`, `partial`) stays for a future source. While
it shipped, `local-election` stayed a `politics` dataset, and its elections
from 2016-01-01 to 2019-12-31 (the CC BY-SA 3.0 years in its recorded licence)
moved, with their contests, candidacies, observations and the rows that depend
on them, to `politics-sharealike`. The module therefore:

- `requires` `politics`, which records `addOns: ["politics-sharealike"]`. Series,
  measures and areas stay whole in `politics`, so the add-on holds only rows.
- carries `cc-by-sa-3.0` as its only licence, with the ShareAlike note in its
  README. `politics` no longer has a licence conflict, so ShareAlike does not
  apply to it or to a download without the add-on. The `licenceConflict`
  mechanism stays for a future source.
- is refused by the assembler without `politics` (`... which is not in this
assembly`), and with both, assembles to a file whose foreign keys all hold.
  No row value changes: `politics` and `politics-sharealike` together have the
  rows `atlas.sqlite` has for politics, and a test checks it.

The API showed both through `requires`, `addOns` and `partial` on `/v1/modules`.

## Build and distribution

`data/build/` stays the internal build cache. The product is a separate tree,
`data/dist/`, laid out for people and agents to navigate:

```
uk-data-atlas-<release>/
  README.md  catalogue.json  licences.json  CHANGELOG.md
  core/  boundaries/  postcodes/
  <theme>/README.md                      generated: topics, datasets, licences
  <theme>/<topic>/<dataset>/
    README.md  dataset.json              measures, geographies, periods, source
    <measure>.parquet  <measure>.csv.gz
  sqlite/
    atlas-<module>.sqlite.zst  atlas-<module>.manifest.json
```

A download is a set of modules. It contains `core/`, the theme and topic
folders those modules cover, and their SQLite files. The assembler (reusing
`assemble-atlas`) can join core plus the chosen modules into one
`atlas.sqlite`. Parquet folders come with a DuckDB views file that reads
whatever folders are present. Core's catalogue lists every module, including
ones not downloaded, so an agent can say "this needs the health module".

This builds on `docs/database-roadmap.md`, tasks 16 and 19 to 24.

## SQLite attach limit

SQLite can attach at most 10 extra databases to one connection by default
(`SQLITE_MAX_ATTACHED`). The `sqlite3` CLI and `node:sqlite` both use 10. The
limit can be raised to 125, but only by recompiling SQLite, which users'
tools won't have done. Attached databases also lose foreign keys across files,
and a view or trigger stored in one file can't refer to tables in another.

So "attach one file per module" breaks once there are more than 10 modules,
and breaks joins before that. Hence one assembled file for SQLite users, and
per-module Parquet for DuckDB users, which has no such limit. With assembly,
the number of modules can grow freely. The split modules add to that count
only in the download: `population-detail` is assembled with core like any other module.

## Website and docs

- Chart panel sections are themes, with topics as collapsible sub-groups,
  both generated from the registry.
- At hundreds of datasets not every card can show at once. Each theme has a
  curated default set; the rest are reached through search and an "add card"
  control. Place pages follow the same rule.
- `/datasets`, docs data pages and `llms.txt` have a page per theme, topic
  and dataset, generated from declarations.
- The hand-kept topic lists (`lib/docs/content/data.ts` and
  `lib/reference/datasets.ts`) are deleted.
- The API refers to datasets by id, never by path. It adds `theme`, `topic`
  and `module` to catalogue and dataset responses, filters on each, and
  `GET /v1/themes` and `GET /v1/modules`.

## Related topics

A dataset has one primary topic, which decides its theme, module, source path
and builds. It may also declare `related` topics, which only change where it is
found. `related` is optional, lists topic ids, and is declared beside `topic`
in the dataset's `dataset.ts`. `DATASET_GUIDES` repeats it, as it does `topic`,
and the consistency test fails if the two differ.

`defineDataset` and the consistency test refuse a `related` topic that is not
in the registry, that is the dataset's own primary topic, or that is listed
twice.

- Website: the chart settings panel lists a related card under the related
  topic, in a "Related" sub-group marked `from <primary topic>`. It is the same
  card, so its toggle, key, default visibility and place in the chart panel are
  unchanged. The chart panel itself still shows a card once, under its primary
  theme.
- Docs: a dataset page shows "Also listed under" with its related topics. A
  topic page lists datasets related to it, and a theme page those related to
  any of its topics, in a "Related" group after the topic's own datasets, each
  linking to the dataset and naming the topic it is filed under.
- API: `relatedTopics` on `GET /v1/datasets` and `GET /v1/datasets/{id}`, left
  off a dataset with none. The `theme`, `topic` and `module` filters match the
  primary topic only, so a related dataset is not returned by them.

Use `related` where people looking in another topic would reasonably expect the
dataset, not for a dataset that merely mentions another subject. Datasets
that already share a primary topic need nothing. Current entries:

| Dataset                     | Primary topic              | Related               |
| --------------------------- | -------------------------- | --------------------- |
| `housing-affordability`     | `prices-and-affordability` | `earnings-and-income` |
| `travel-to-work`            | `commuting`                | `labour-market`       |
| `council-tax`               | `housing-stock`            | `public-finance`      |
| `electric-vehicle-chargers` | `vehicles`                 | `energy`              |
| `fuel-poverty`              | `poverty`                  | `energy`              |

## Merged datasets

Task 15 merged datasets that were one measure split by geography, keeping the
old ids as aliases (`DATASET_ALIASES` in
`packages/datasets/src/declaration/datasetAliases.ts`).

| Retired id                            | Now                                              |
| ------------------------------------- | ------------------------------------------------ |
| `regional-gdp-itl1`, `-itl2`, `-itl3` | `regional-gdp`, geography `itl1`, `itl2`, `itl3` |
| `school-performance-constituency`     | `school-performance`, geography `constituency`   |

A dataset declares its primary `boundary` and any others in
`additionalBoundaryTypes`. Charts and maps read only the primary one. A part of
the payload says which geography it is on in its header, and `partPerGeography`
keeps each part's series on that geography.

On the API an alias works anywhere a dataset id is taken. `/v1/datasets/<old>`
answers 308 to the merged dataset. `datasetId=<old>` is rewritten to the merged
id, and on `/v1/data/*` requests `geography` is set to the old geography unless
the caller gave one. A rewritten response carries `content-location`. The
website redirects `/docs/v1/datasets/:theme/:topic/<old>` and
`/atlas/:location/<old>`.

Kept separate by decision, because they are not one measure split by geography.
Each stays its own dataset; none is open work under task 15.

- `brexit` and `brexit-constituency`: the constituency figures are Hanretty's
  modelled estimates from a different publisher, source and licence, and carry
  one measure (`pctLeave`) against the referendum count. They share the
  `referendums` topic, so task 17 needed no `related` entry for them.
- `population`, `population-uk` and `population-constituency`: three ONS
  releases with their own reference years, workbooks and layouts. The ward
  dataset drives the chunked map and the population summary. Task 16 moved
  `population` and `population-uk` into the `population-detail` module without
  merging them, so they stay separate datasets. The three share the
  `population-estimates` topic, so task 17 needed no `related` entry.
- `life-expectancy` and `life-expectancy-series`: the series is a 20-period
  history with confidence intervals on the 2025 code vintage, the snapshot is
  two tables on 2023 codes, so a merged chart would list every period as a
  snapshot. They share the `life-expectancy` topic, so task 17 needed no
  `related` entry.
- `general-election` and `historical-general-election`: the 1918 to 2019
  results are grouped into broad party families on constituency vintages the
  atlas has no geometry for, from a different publisher. They share the
  `general-elections` topic, so task 17 needed no `related` entry.

Follow-up for task 18: the external source folder
`school-performance-constituency` and its `meta.json` still carry the old id.
`DATASET_SOURCES` maps the folder to `school-performance`. Rename the folder
and its `meta.json` when the source data is next refreshed, then remove the
mapping.

## Staged sources

`data/source/_staging/<name>/` holds sources that are downloaded but not built:
no dataset reads them, they have no theme or topic, and the registry does not
know them. Task 18 decided to keep them here rather than build or delete them.
The folder is flat, one level of `<name>`, and the name is the source's `id`.

Staged sources never reach a build, the API, the docs or the website. The path
resolver has no entry for them (`sourceInput("_staging/...")` throws), and every
walk of `data/source` skips the folder through `isStagedPath` in
`packages/datasets/src/declaration/sources.ts`:

- the build cache and the stage input lists (`pipeline/src/build/cache.mjs`,
  `pipeline/src/build/inputs.mjs`), so editing a staged file rebuilds nothing;
- dataset discovery and the source inventory, so a staged `meta.json` is not
  published and does not have to parse for a build to pass;
- the dist generator (`pnpm data:dist`), so no module manifest, README or
  licence list mentions a staged source. Module builds and manifests read the
  registry, which has no staged entry.

Each staged folder keeps a valid `meta.json` with `"kind": "staged"`, an `id`
equal to the folder name, and no `dataset` (nothing is built from it). The kind
is the staged status and `notes` carries any caveat, so the schema needed no new
field. `tests/built/data/sourceFolders.test.ts` treats everything under
`_staging/` as staged and checks that, and `tests/data/sourceDatasets.test.ts`
checks that no source in the table sits in it. There is no allowlist: a source
is either in the table or in `_staging/`.

Source data is not in git, so nothing here is a `git mv`.
`node scripts/migrations/source-layout.mjs` moves the staged folders into
`_staging/` as part of the layout move (`--dry-run` lists them first), rewrites
`.source-release.json` to match, and does nothing to a checkout already there.
`pnpm data:download` runs it. Run it by hand on a server, as for any other
layout change.

To promote a staged source:

1. Move the folder to `data/source/<theme>/<topic>/<dataset>/`, named for the
   dataset id.
2. In its `meta.json`, drop `"kind": "staged"` and set `"dataset"` to that id.
3. Declare the dataset (`packages/datasets/src/<theme>/<topic>/<dataset>/`),
   add the source to `SOURCES` and `DATASET_SOURCES`, and add the loader or
   duckdb step that reads it.
4. Run the consistency tests, then publish a data release so downloads arrive
   with the folder in place.

The 14 staged sources. The first eight are the ones task 18 named; the other six
turned up when the task 3 test was written.

| Source                        | What it is                                                                                        | Why it is not built yet                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `childhood-vaccination-cover` | UKHSA childhood immunisation coverage (COVER), England, 2025-26, by upper tier authority.         | No dataset or loader yet.                                                                          |
| `english-prescribing-dataset` | NHSBSA monthly prescriptions by practice and medicine code, July 2026 (about 640 MB).             | Needs an aggregation step and a size decision. A candidate second dataset for `nhs-services`.      |
| `gp-appointments`             | NHS England appointments in general practice, July 2026, with practice and PCN breakdowns.        | Experimental statistics, no loader. A candidate for `nhs-services`.                                |
| `gp-registered-patients`      | NHS England GP registered patients, July to September 2026, with age and sex and an LSOA extract. | No dataset or loader yet. A candidate for `nhs-services`.                                          |
| `hospital-admitted-care`      | NHS England admitted patient care activity (HES), 2025-26, by provider and specialty.             | Activity by provider, not by area, so it has no map geography yet. A candidate for `nhs-services`. |
| `ons-deaths-by-area`          | ONS monthly registered deaths by local authority, England and Wales, 2006 to August 2026.         | No loader; a monthly deaths dataset is not designed yet.                                           |
| `primary-care-workforce`      | NHS England GP, nurse and other primary care staff, June 2026, by practice and PCN.               | Staff by practice, not by area, and no loader.                                                     |
| `household-economic-activity` | ONS households by combined economic activity (working, mixed, workless) by local authority, 2025. | No loader yet.                                                                                     |
| `census-2021-22-uk-wide`      | GeoDS harmonised UK census small-area tables, 25 tables over 239,023 areas.                       | A third party harmonisation rather than an official release, and no loader.                        |
| `ethnic-group-by-age-and-sex` | Census 2021 ethnic group by sex and single year of age, England and Wales, to local authority.    | Not read by any loader.                                                                            |
| `england-wales`               | ONS mid-year population estimates for England and Wales, with a series back to 1838.              | No loader. Released ahead of the UK-wide estimates, which are the ones built.                      |
| `by-age-and-duration`         | ONS UNEM01 seasonally adjusted UK unemployment by age and duration, monthly from 1992.            | National totals only, so there is no area to map.                                                  |
| `local-indicators`            | ONS regional labour market LI01 employment, unemployment and inactivity by local authority.       | No loader yet, and one period per release.                                                         |
| `flood-risk`                  | Flood risk and flood history from the EA, SEPA and NRW (about 2 GB).                              | The datasets differ in model, vintage and geography, so what to show needs designing first.        |

## Tasks

**P0** stops drift and is cheap. **P1** is the restructure. **P2** improves
quality and size. **P3** is product polish.

Status on 2026-11-29, checked against the code:

- Tasks 1 to 7 and 9 to 13 are done. Themes and topics live in
  `packages/datasets/src/declaration/taxonomy.ts` and `DATASET_MODULES` is gone.
  Every dataset declares a primary topic (`tests/data/datasetTopics.test.ts`);
  `atlas.sqlite` stores only the derived `dataset.module`, not the topic.
  Sources sit at `data/source/<theme>/<topic>/<dataset>/` under their ids, and
  every dataset `meta.json` carries `dataset`. The chart sections come from the
  themes. The docs topic lists are deleted. `GET /v1/themes` and
  `GET /v1/modules` exist. `data:dist` and the 15 module builds under
  `data/build/modules/` exist.
- Task 8 is mostly done: `lib/datasets/` still holds a few per-dataset files
  (`brexit.ts`, `generalElection.ts`, `localElection.ts`, `population.ts`) beside
  the shared card code.
- Task 14 is half done: each section shows a curated default set (the last four
  general and local elections, for example), but there is no search or
  "add card" control yet.
- Tasks 19 and 20 have not started.

| #   | Priority | Task                                                                                                                                                                                                                                                                         |
| --- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P0       | Ratify themes, topics and the classification rules. Replace `DATASET_MODULES` with a theme and topic registry, and point `docs/dataset-declarations.md` here.                                                                                                                |
| 2   | P0       | Give every dataset a primary topic (and so a theme). Every dataset in `atlas.sqlite` has one, non-null, and the old `module` column is derived from it.                                                                                                                      |
| 3   | P0       | Consistency test: source path matches declared theme and topic; every source folder has a `meta.json` naming its dataset; unused sources are in `_staging/`; ids are unique.                                                                                                 |
| 4   | P0       | Generate website chart sections from themes and topics. Fixes the 19-card Economics group.                                                                                                                                                                                   |
| 5   | P1       | Move source folders to `data/source/<theme>/<topic>/<dataset>/`, including the core, boundaries and postcodes split. Loaders resolve paths from their declaration.                                                                                                           |
| 6   | P1       | Rename source folders to dataset ids (see Problem).                                                                                                                                                                                                                          |
| 7   | P1       | Finish the declarations migration into `packages/datasets/src/<theme>/<topic>/<dataset>/`, theme by theme, dissolving `statisticsDatasets/*.ts`.                                                                                                                             |
| 8   | P1       | Move custom charts to `components/datasets/<theme>/<topic>/<dataset>/`; delete per-dataset files in `lib/datasets/` as each dataset is declared.                                                                                                                             |
| 9   | P1       | Docs: pages per theme, topic and dataset from declarations; group `/datasets`, `llms.txt` and API docs the same way; delete the old topic lists.                                                                                                                             |
| 10  | P1       | API: `theme`, `topic` and `module` on responses, filters, `GET /v1/themes`, `GET /v1/modules`.                                                                                                                                                                               |
| 11  | P1       | `meta.json` schema with `dataset`, replacing `topics`.                                                                                                                                                                                                                       |
| 12  | P1       | Module manifests (id, topics, licence, core compatibility) and the `data/dist/` layout with generated READMEs.                                                                                                                                                               |
| 13  | P1       | Per-module SQLite and Parquet builds plus the assembler (roadmap tasks 19 to 23).                                                                                                                                                                                            |
| 14  | P1       | Website: curated default cards per theme, plus search and "add card" for the rest.                                                                                                                                                                                           |
| 15  | P2       | Done for `regional-gdp` and `school-performance`, with API aliases. `brexit`, `population`, `life-expectancy` and `general-election` are kept separate by decision (see "Merged datasets").                                                                                  |
| 16  | P2       | Done: `pnpm data:sizes`, `population-detail` and the `politics-sharealike` add-on, since removed (see "Module sizes and splits").                                                                                                                                            |
| 17  | P2       | Done: `related` topics are validated and cross-listed in the website settings panel, the docs and the API (see "Related topics"). The task 15 pairs share a primary topic, so they need no entry.                                                                            |
| 18  | P2       | Done: the 14 unused sources are staged in `_staging/` (see "Staged sources"). At the next data refresh, rename the external `school-performance-constituency` folder and its `meta.json` (`dataset`) to match `school-performance`, then drop its `DATASET_SOURCES` mapping. |
| 19  | P3       | Bundles for sale (for example public services, full) with download sizes.                                                                                                                                                                                                    |
| 20  | P3       | Theme icons and colours, used across website, docs and published READMEs.                                                                                                                                                                                                    |

The optional `crosswalk-checks` module holds edge measurements used by crosswalk API responses. Assemble it with core to reconstruct those responses; its source and licence information conservatively combines core and boundary sources. Core and module files must share a compatibility key.
