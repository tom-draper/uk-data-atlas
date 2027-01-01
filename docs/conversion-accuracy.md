# Conversion accuracy

How well a figure published for one set of areas can be moved onto another, what
the atlas does with the answer, and what it refuses to do.

Every number here comes from two stage runs on 2026-11-11, against the atlas
base built the same day: `conversion-backtest` (tables in
`data/build/conversion-backtest/backtest-tables.md`) and `converted-series`
(tables in `data/build/converted-series/converted-series.md`). The tables below
are copied from those files. Run `pnpm data:build` to make them again.

## Summary

- **Exact regrouping is safe to show.** Where every source area lies wholly in
  one target area, the converted value is the sum of published values, with no
  estimate in it. Local authority to local authority, and LSOA to local
  authority for administrative counts, reproduced the published figure on every
  value compared.
- **An exact regrouping is exact arithmetic, not always the figure the publisher
  would print.** Census counts are perturbed for disclosure at every level, so
  LSOA counts added up to an authority differ from the published authority count
  (median 0.28%, 95th percentile 2.6%). Ward population estimates added up to an
  authority differ from the authority estimates by a similar amount.
- **An estimated split of a total population is good.** Wards to constituencies
  by residents: median error 0.083%, largest 1.34%. Constituencies to local
  authorities by residents: median 0.171%, 95th percentile 1.05%, largest 10.0%
  (Isles of Scilly).
- **An estimated split of population by single year of age is kept, with wide
  bounds.** Wards to constituencies by the postcodes they share, for persons:
  median error 0.293%, 95th percentile 2.02%, largest 55.21% (Reading Central,
  age 19, where students are). Its factor is 6.90, so the median half width of
  a bound is 12.08% and the 95th percentile 47.77%. The bounds held all 27,027
  persons values, and all 54,044 male and female values held out from the fit.
- **An estimated split of anything else is refused.** Splitting an age and sex
  group by total residents gave errors up to 207.64%. Bases other than residents
  were worse than residents on every case. Best-fit lookups used as a conversion
  were wrong by up to 13.82% while looking exact.
- **The bounds are honest and wide.** They held the published figure on all but
  one of 3,134 checked values, 802 of them held out from the fit. They are
  much wider than the typical error.
- The atlas now holds 1,023 converted series: 1,414,818 regrouped values and
  27,599 estimated ones, each scored for the share that is exact and how many target
  areas it fills. 42 of 96 measures are refused outright, each with its reason.

## Method

### Carrying a value

A conversion follows a pinned route of crosswalks from the source release to the
target release (`pipeline/src/conversion/pinnedRoutes.ts`). Each source value is
shared between its target areas by the edge weights in `v_crosswalk_weight` on
one weight basis, and the parts landing in a target are added. Alongside the
value, each target carries:

- `atRisk`: how much of the value came through an edge with a weight below 1,
  on any step. A split stays at risk only until a later step brings every piece
  of the source area back into one target, which then holds it whole and exact,
  as when a local authority split by a boundary change is regrouped into its
  ITL2 area.
- the crosswalks that split it, and how much was pruned from its sources (pairs
  under 1% that the crosswalk dropped).

A value with nothing at risk is **regrouped**. Anything else is **split**.

A target gets no value, and a gap with a reason, when:

| Reason               | Meaning                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `missing-input`      | A source area that feeds the target has no observed value for the period.                                                                                          |
| `best-fit-straddler` | A best-fit edge puts a whole source area in a target that holds only part of it.                                                                                   |
| `no-weight`          | An edge on the route has no weight on the basis.                                                                                                                   |
| `unmeasured-split`   | The value was split and the split is not one the backtest has measured for this measure.                                                                           |
| `not-carried`        | Recorded against a source area: no crosswalk on the route carries it anywhere. A source area in a nation the target release does not cover is left out, not a gap. |
| `no-denominator`     | A rebuilt ratio whose converted denominator is not above zero.                                                                                                     |
| `not-combinable`     | A carried measure, and the target is not the whole of one source area, nor made of whole areas for a measure estimated by residents.                               |

Only observed values are converted. A source value that is suppressed, flagged
or itself estimated is treated as missing, so the source's status flags never
need to be carried.

### Rules by measure

`pipeline/src/conversion/rules.ts` decides the rule from the measure table and
nothing else, and the result is stored in `measure_conversion`.

- **sum**: an additive count or amount. Parts are added.
- **rebuild**: a ratio whose numerator and denominator measures are named. Each
  is converted and the ratio is taken again. A ratio is never averaged. A
  weighted mean that names the count it is weighted by is rebuilt the same way:
  mean times weight, and the weight, are each converted and divided again. Only
  an exact regrouping is kept, and a target reached by a mean without its
  weight, or a weight without its mean, is a `missing-input` gap. A weight of
  zero is the exception: a ward with no sales has no mean price, and adds
  nothing to its council's.
- **carry**: a median, a mean or a rate whose parts are not held. It cannot be
  combined, but it describes its area alone, so it is carried unchanged where
  one source area is the whole of one target area. An unchanged council keeps
  its series. Any other target is a `not-combinable` gap. The reason it is not
  combined is stored. A mean, share or rate of people on the allowlist in
  `rules.ts` is also estimated where several whole source areas make up a
  target: see below.
- **refuse**: a rank, an index or a category. It describes an area against the
  other areas of its release, so it means nothing on another release even where
  the area is unchanged. The reason is stored.

#### Means of people estimated by residents

A carried mean, share or rate of people, such as life expectancy, the claimant
rate or smoking prevalence, is estimated on a target made entirely of whole
source areas as the mean of their values weighted by residents. Its own weights
(deaths, the economically active, survey respondents) are not held, and
residents stand in for them. Each source area's residents are its
`area_version.population`, or those of the same area on the release nearest in
year where its own release holds none. A target that takes part of any area,
or is fed by an area with no value or no residents, stays a gap.

The value is stored as estimated. Its bounds are the smallest and largest of
the values it was made from. Any mean with positive weights lies between them,
so they hold whatever the true weights were.

Residents were checked as a stand-in in two ways:

- **Against published values.** Life expectancy from authorities onto counties
  and unitary authorities: the 95th percentile error is 0.12 years, 0.07 of
  the spread of the published values (1.76 years).
- **Against the true weights.** For means whose weights are held (turnout,
  GCSE grades 4 and 5, attainment 8), residents were used in place of the
  weights from authorities onto counties and unitary authorities, ceremonial
  counties, regions and ITL3. The 95th percentile difference is 0.05 to 0.14
  of the spread of values, about 0.3% to 1.1% of the value.

Median pay was left out: residents weight it worse (0.17 to 0.31 of the
spread), and a median is not a mean. Changes, differences, intervals, a share
of land, council tax per dwelling and the house price to earnings ratio are
left out too.

It adds 50,341 estimated values. Coverage of these measures on ceremonial
counties rose from about 0.12 to 0.90 to 0.98, and on ITL3 from about 0.55 to
0.88 to 1.0. ITL1 and ITL2 gained series that had no value before.

A `sum` measure also names the one weight basis a split of it has been
backtested on, or none. Only `population` on the `population` basis has one,
for its total and for its single years of age.

### The backtest

Each case converts a published series onto areas where the same quantity is
also published, and compares. Error is the absolute difference as a share of the
published value. A value is exact when it matches to within rounding. Cases are
declared in `pipeline/src/conversion/backtestCases.ts`.

### Bounds

For each splitting method and weight basis, the backtest takes every split value
and divides its absolute error by its amount at risk. The largest ratio seen,
rounded up to two decimal places, is the method's error factor. A converted
value's bounds are its value plus and minus the factor times its own amount at
risk. A method and basis with no factor has no bounds, and a value split that
way is refused.

A factor is also fitted for each measure class. A total population and
population by single year of age are separate classes, because the same method
misses the age groups by far more. A class with no factor is not split.

### What is stored

| Table                                                                                                                       | Holds                                                                           |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `series`                                                                                                                    | The converted series: `method = 'converted'`, `derived_from_id` set.            |
| `series_input`                                                                                                              | Every input series and its role (value, numerator, denominator, weight).        |
| `series_conversion`                                                                                                         | The rule, the weight basis, the exact share and coverage of the series, a note. |
| `series_crosswalk`                                                                                                          | The crosswalks of the route, in order, and their direction.                     |
| `series_estimate`                                                                                                           | Each estimated value and the share of it a split apportioned.                   |
| `series_gap`                                                                                                                | Each area and period with no value, and why.                                    |
| `series_not_carried`, `not_carried_set`                                                                                     | The source areas a step dropped (`not-carried`), as sets series share.          |
| `measure_conversion`                                                                                                        | The rule of every measure, and the reason for a refusal.                        |
| `conversion_skip`                                                                                                           | The published series left out of a standard release, by reason.                 |
| `conversion_backtest`, `conversion_backtest_gap`, `conversion_backtest_worst`, `conversion_error`, `conversion_error_check` | The backtest results below.                                                     |

A regrouped value has status `derived` and no bounds. A split value has status
`estimated` and both bounds. No converted value has status `observed`: the copy
into the atlas fails if one does. In the atlas built on 2026-11-24, the 2,079
converted series hold 4,287,147 derived values with no bounds, 81,515 estimated
values with bounds (116 series), and no observed value. Every estimated
converted value has both bounds and every derived one has neither. The 2,714
published series are unchanged: their only bounds are the 15,796 confidence
intervals their publishers give.

### How a bound is represented

The bounds are two absolute values in the value's own unit, in
`observation.lower` and `observation.upper`, beside `value`. They are not a
relative error and not a confidence interval: they are `boundsOf` in
`pipeline/src/conversion/errorModel.ts`, the value plus and minus the factor
times its amount at risk, with the lower bound widened by any pruned amount and
floored at zero. The status says which kind of range a row holds: `estimated`
on a converted series is a conversion bound, `observed` on a published series is
the publisher's interval. No new column or table was added for them.

The amount at risk itself is not stored, only `series_estimate.estimated_share`,
so a bound cannot be recomputed from the stored columns. The hand-checked case
in `pipeline/tests/conversion/convertEntry.test.ts` checks it end to end: 80
split in half with risk 0.1 on each edge and a factor of 1.5 gives 40 within 28
to 52, and the regrouped areas beside it keep no bounds.

They cost about 1.27 MB of the 1,195 MB atlas (0.1%): 15.5 bytes a row over the
81,515 bounded rows, against NULLs.

### Where the bounds are served

- **API.** `GET /v1/data/{measure}/series?on=geography/release` gives a
  `weighted` value its `bounds` (`lower`, `upper`). A `native` value keeps any
  publisher `confidenceInterval` and an `exact` value has neither. The rename
  from `confidenceInterval` is in the API changelog for 2026-11-24, as a
  breaking change under early access.
- **App.** Council trend charts draw a weighted point's bounds as a band
  (`pipeline/src/places/buildPlaceTrends.ts`, `components/places/PlaceTrends.tsx`).
- **MCP.** `get_series` tells agents to quote the bounds of a weighted value.
- **Downloads.** No download carries a converted value, so none carries a
  conversion bound. The observation exports' `lowerBound` and `upperBound` are
  publisher intervals. `to=` serves only reviewed exact conversions, which have
  no bounds.

Every query in the codebase that reads `series` names the method it wants, and a
test fails on one that does not
(`pipeline/tests/storage/seriesReadersNamePublished.test.ts`). No reader that existed
before this work returns a converted value.

## Backtest results

### The noise floor

The census cases measure how far a sum of published parts sits from the
published whole when no boundary has changed and no weight is used. This is the
floor: no conversion of census counts can do better.

| Case                                  | Basis      | Values    | Series | Periods | Compared | Exact  | Median error | p95 error | Max error | Max absolute |
| ------------------------------------- | ---------- | --------- | ------ | ------- | -------- | ------ | ------------ | --------- | --------- | ------------ |
| noise-census-2021-ts001               | population | regrouped | 3      | 1       | 21,792   | 67.6%  | 0.000%       | 1.250%    | 100.00%   | 8            |
| noise-census-2021-ts003               | population | regrouped | 15     | 1       | 108,960  | 46.1%  | 0.119%       | 4.762%    | 150.00%   | 23           |
| noise-census-2021-ts007a              | population | regrouped | 18     | 1       | 130,752  | 48.9%  | 0.117%       | 0.847%    | 13.64%    | 9            |
| noise-census-2021-ts021               | population | regrouped | 19     | 1       | 138,016  | 60.7%  | 0.000%       | 10.526%   | 400.00%   | 8            |
| noise-census-2021-ts037               | population | regrouped | 6      | 1       | 43,584   | 50.1%  | 0.000%       | 1.379%    | 13.89%    | 12           |
| noise-census-2021-ts054               | population | regrouped | 9      | 1       | 65,376   | 49.1%  | 0.036%       | 7.843%    | 400.00%   | 15           |
| noise-census-2021-ts066               | population | regrouped | 10     | 1       | 72,640   | 40.9%  | 0.056%       | 2.632%    | 37.50%    | 22           |
| regroup-census-lsoa-la-2023           | population | regrouped | 19     | 1       | 6,042    | 13.4%  | 0.281%       | 2.617%    | 13.33%    | 32           |
| regroup-census-lsoa-msoa-la-2023      | population | regrouped | 19     | 1       | 6,042    | 13.4%  | 0.281%       | 2.617%    | 13.33%    | 32           |
| regroup-census-lsoa-la-2026           | population | regrouped | 19     | 1       | 6,023    | 13.4%  | 0.280%       | 2.621%    | 13.33%    | 32           |
| regroup-la-2021-2023-ethnicity        | population | regrouped | 19     | 1       | 76       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| regroup-la-2021-2023-car-availability | population | regrouped | 5      | 1       | 20       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| regroup-la-2021-2023-qualification    | population | regrouped | 8      | 1       | 32       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| regroup-la-2021-2023-travel-to-work   | population | regrouped | 9      | 1       | 36       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |

The `noise-` cases add LSOA counts to MSOAs. The large percentage errors are on
very small cells (largest absolute difference 23). Regrouping authorities from
2021 to 2023 is exact, because it adds published authority counts.

### Exact regroupings

| Case                              | Basis      | Values    | Series | Periods | Compared | Exact  | Median error | p95 error | Max error | Max absolute |
| --------------------------------- | ---------- | --------- | ------ | ------- | -------- | ------ | ------------ | --------- | --------- | ------------ |
| regroup-ward-la-2023              | population | regrouped | 273    | 1       | 86,268   | 11.7%  | 0.295%       | 1.607%    | 16.47%    | 728          |
| regroup-ward-la-2026              | population | regrouped | 273    | 1       | 85,722   | 11.7%  | 0.295%       | 1.605%    | 16.47%    | 728          |
| regroup-la-2022-2024-claimants    | population | regrouped | 2      | 1       | 8        | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| regroup-la-2019-2024-unemployment | population | regrouped | 1      | 26      | 88       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| regroup-lsoa-la-2024-collisions   | population | regrouped | 4      | 1       | 4        | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |

The ward cases do not show a conversion error. Ward and authority population
estimates are separate publications, and wards added up do not equal the
authority figure for single years of age (largest 16.47%, Runnymede, women aged
24, 416 against 498). The atlas does not convert ward population to authorities
for this reason: the published authority series is used instead. The three
administrative cases are exact on every value.

### Estimated splits and chains

| Case                                | Basis      | Values    | Series | Periods | Compared | Exact  | Median error | p95 error | Max error | Max absolute |
| ----------------------------------- | ---------- | --------- | ------ | ------- | -------- | ------ | ------------ | --------- | --------- | ------------ |
| split-ward-constituency-overlap     | population | regrouped | 1      | 1       | 276      | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-overlap     | population | split     | 1      | 1       | 297      | 17.2%  | 0.083%       | 0.539%    | 1.34%     | 1,475        |
| split-ward-constituency-overlap     | households | regrouped | 1      | 1       | 276      | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-overlap     | households | split     | 1      | 1       | 297      | 16.8%  | 0.101%       | 0.636%    | 2.43%     | 2,733        |
| split-ward-constituency-overlap     | dwellings  | regrouped | 1      | 1       | 276      | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-overlap     | dwellings  | split     | 1      | 1       | 297      | 17.5%  | 0.123%       | 0.803%    | 2.75%     | 2,877        |
| split-ward-constituency-overlap     | postcodes  | regrouped | 1      | 1       | 276      | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-overlap     | postcodes  | split     | 1      | 1       | 297      | 16.8%  | 0.281%       | 1.719%    | 6.15%     | 6,443        |
| split-ward-constituency-best-fit    | population | regrouped | 1      | 1       | 403      | 84.1%  | 0.000%       | 5.896%    | 13.82%    | 13,808       |
| split-constituency-la               | population | regrouped | 1      | 1       | 32       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-constituency-la               | population | split     | 1      | 1       | 286      | 0.0%   | 0.171%       | 1.051%    | 10.03%    | 4,401        |
| split-constituency-la               | households | regrouped | 1      | 1       | 32       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-constituency-la               | households | split     | 1      | 1       | 286      | 0.0%   | 0.494%       | 2.521%    | 15.94%    | 8,918        |
| split-constituency-la               | dwellings  | regrouped | 1      | 1       | 32       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-constituency-la               | dwellings  | split     | 1      | 1       | 286      | 0.0%   | 0.631%       | 2.746%    | 22.23%    | 7,010        |
| split-constituency-la               | postcodes  | regrouped | 1      | 1       | 32       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-constituency-la               | postcodes  | split     | 1      | 1       | 286      | 0.0%   | 2.242%       | 10.107%   | 55.17%    | 21,012       |
| split-constituency-la-2022          | population | regrouped | 1      | 1       | 32       | 0.0%   | 0.084%       | 0.488%    | 1.19%     | 4,166        |
| split-constituency-la-2022          | population | split     | 1      | 1       | 286      | 0.0%   | 0.298%       | 1.209%    | 20.79%    | 4,975        |
| chain-ward-constituency-la          | population | regrouped | 273    | 1       | 6,552    | 14.5%  | 0.302%       | 1.584%    | 10.00%    | 424          |
| chain-ward-constituency-la          | population | split     | 273    | 1       | 79,170   | 1.7%   | 1.850%       | 9.850%    | 207.64%   | 1,718        |
| chain-ward-constituency-2019-2024   | population | regrouped | 1      | 1       | 37       | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| chain-ward-constituency-2019-2024   | population | split     | 1      | 1       | 516      | 1.0%   | 0.165%       | 0.910%    | 2.39%     | 3,198        |
| split-ward-constituency-age-persons | population | regrouped | 91     | 1       | 25,116   | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-age-persons | population | split     | 91     | 1       | 27,027   | 24.8%  | 0.293%       | 2.025%    | 55.21%    | 790          |
| split-ward-constituency-age-by-sex  | population | regrouped | 182    | 1       | 50,242   | 100.0% | 0.000%       | 0.000%    | 0.00%     | 0            |
| split-ward-constituency-age-by-sex  | population | split     | 182    | 1       | 54,044   | 29.8%  | 0.352%       | 2.319%    | 58.45%    | 408          |

Reading the table:

- **Wards to constituencies, postcode-overlap.** The 276 constituencies made of
  whole wards are exact on every basis. The 297 split ones are best on
  residents, then households, dwellings and postcodes.
- **Wards to constituencies, best-fit.** The lookup crosswalk calls 403
  constituencies regrouped and gets 84.1% exact, with errors up to 13.82%
  (Chesham and Amersham) on the rest. It refuses 170 as straddlers. A best-fit
  crosswalk is never used to convert.
- **Constituencies to local authorities.** On the census year the weights were
  taken in, median 0.171%. A year later, held out, median 0.298%. The largest
  errors are the two smallest authorities, Isles of Scilly and City of London.
- **Chain of two splits, by age and sex.** Median 1.85%, 95th percentile 9.85%,
  largest 207.64% (Vale of Glamorgan, women aged 20, 1,276.7 against 415). A
  share of all residents does not say where the students are. This is why a
  breakdown is never split.
- **Chain through 2019 constituencies.** Held out from the fit: median 0.165%,
  largest 2.39% (Brent East).
- **Wards to constituencies by single year of age.** The 91 persons series
  (ages 0 to 89 and 90 and over) are the fit. Median error 0.293%, 95th
  percentile 2.03%, largest 55.21% (Reading Central, age 19: 2,221.0 against
  1,431). The two next worst are also age 19, Earley and Woodley and Brighton
  Kemptown and Peacehaven, both near 35%. The 182 male and female series are
  held out and behave the same: median 0.352%, largest 58.45% (Reading
  Central, men aged 19). The large errors are students, whom a share of the
  postcodes two areas have in common does not place.

### Published truths with no converted value

| Case                                | Basis      | Areas by reason                              |
| ----------------------------------- | ---------- | -------------------------------------------- |
| regroup-census-lsoa-la-2026         | population | best-fit-straddler 19                        |
| regroup-ward-la-2023                | population | missing-input 12,285                         |
| regroup-ward-la-2026                | population | best-fit-straddler 546, missing-input 12,285 |
| regroup-la-2022-2024-claimants      | population | missing-input 714                            |
| regroup-la-2019-2024-unemployment   | population | missing-input 8,764                          |
| regroup-lsoa-la-2024-collisions     | population | missing-input 1,396                          |
| split-ward-constituency-overlap     | population | missing-input 2                              |
| split-ward-constituency-overlap     | households | missing-input 2                              |
| split-ward-constituency-overlap     | dwellings  | missing-input 2                              |
| split-ward-constituency-overlap     | postcodes  | missing-input 2                              |
| split-ward-constituency-best-fit    | population | best-fit-straddler 170, missing-input 2      |
| split-constituency-la               | population | missing-input 43                             |
| split-constituency-la               | households | missing-input 43                             |
| split-constituency-la               | dwellings  | missing-input 43                             |
| split-constituency-la               | postcodes  | missing-input 43                             |
| split-constituency-la-2022          | population | missing-input 43                             |
| chain-ward-constituency-la          | population | missing-input 12,831                         |
| chain-ward-constituency-2019-2024   | population | no-weight 14, missing-input 8                |
| split-ward-constituency-age-persons | population | missing-input 182                            |
| split-ward-constituency-age-by-sex  | population | missing-input 364                            |

Most `missing-input` gaps are areas outside the source's coverage. Ward
population is England and Wales only, so the 43 authorities missing from the
constituency cases are those of Scotland and Northern Ireland.

### Error factors

| Method             | Basis      | Measured on               | Fitted on                           | Split values | Median factor | p95 factor | Max factor | Factor used | Pruned only | Pruned only exact |
| ------------------ | ---------- | ------------------------- | ----------------------------------- | ------------ | ------------- | ---------- | ---------- | ----------- | ----------- | ----------------- |
| postcode-overlap   | population | total population          | split-ward-constituency-overlap     | 247          | 0.054         | 1.009      | 1.030      | 1.03        | 50          | 50                |
| postcode-overlap   | households | total population          | split-ward-constituency-overlap     | 247          | 0.085         | 1.009      | 5.999      | 6.00        | 50          | 50                |
| postcode-overlap   | dwellings  | total population          | split-ward-constituency-overlap     | 247          | 0.091         | 1.009      | 4.284      | 4.29        | 50          | 50                |
| postcode-overlap   | postcodes  | total population          | split-ward-constituency-overlap     | 247          | 0.217         | 1.012      | 1.166      | 1.17        | 50          | 50                |
| postcode-overlap   | population | population by age and sex | split-ward-constituency-age-persons | 22,468       | 0.242         | 1.019      | 6.895      | 6.90        | 4,559       | 4,559             |
| population-overlap | population | total population          | split-constituency-la               | 286          | 0.010         | 0.058      | 0.364      | 0.37        | 0           | 0                 |
| population-overlap | households | total population          | split-constituency-la               | 286          | 0.032         | 0.130      | 0.353      | 0.36        | 0           | 0                 |
| population-overlap | dwellings  | total population          | split-constituency-la               | 286          | 0.039         | 0.161      | 0.373      | 0.38        | 0           | 0                 |
| population-overlap | postcodes  | total population          | split-constituency-la               | 286          | 0.141         | 0.433      | 1.081      | 1.09        | 0           | 0                 |

"Pruned only" counts values carried whole from a ward whose dropped pairs put a
little of it elsewhere. All 50 matched the published figure, and so did all
4,559 in the age fit, so pruning under 1% is not treated as a split. The age
fit's 22,468 are the 27,027 persons values less those 4,559.

### Do the bounds hold the truth

| Case                                | Basis      | Factor of          | Factor | Held out | Values | Truth within bounds | Median error | Median half width | p95 half width |
| ----------------------------------- | ---------- | ------------------ | ------ | -------- | ------ | ------------------- | ------------ | ----------------- | -------------- |
| split-ward-constituency-overlap     | population | postcode-overlap   | 1.03   | no       | 297    | 297 (100.0%)        | 0.083%       | 1.82%             | 6.97%          |
| chain-ward-constituency-2019-2024   | population | postcode-overlap   | 1.03   | yes      | 516    | 516 (100.0%)        | 0.165%       | 23.69%            | 66.13%         |
| split-ward-constituency-age-persons | population | postcode-overlap   | 6.90   | no       | 27,027 | 27,027 (100.0%)     | 0.293%       | 12.08%            | 47.77%         |
| split-ward-constituency-age-by-sex  | population | postcode-overlap   | 6.90   | yes      | 54,044 | 54,044 (100.0%)     | 0.352%       | 12.04%            | 48.11%         |
| split-ward-constituency-overlap     | households | postcode-overlap   | 6.00   | no       | 297    | 297 (100.0%)        | 0.101%       | 10.41%            | 40.59%         |
| split-ward-constituency-overlap     | dwellings  | postcode-overlap   | 4.29   | no       | 297    | 297 (100.0%)        | 0.123%       | 7.43%             | 29.27%         |
| split-ward-constituency-overlap     | postcodes  | postcode-overlap   | 1.17   | no       | 297    | 297 (100.0%)        | 0.281%       | 2.23%             | 7.84%          |
| split-constituency-la               | population | population-overlap | 0.37   | no       | 286    | 286 (100.0%)        | 0.171%       | 5.94%             | 18.25%         |
| split-constituency-la-2022          | population | population-overlap | 0.37   | yes      | 286    | 285 (99.7%)         | 0.298%       | 5.92%             | 18.23%         |
| split-constituency-la               | households | population-overlap | 0.36   | no       | 286    | 286 (100.0%)        | 0.494%       | 5.73%             | 17.78%         |
| split-constituency-la               | dwellings  | population-overlap | 0.38   | no       | 286    | 286 (100.0%)        | 0.631%       | 6.08%             | 18.91%         |
| split-constituency-la               | postcodes  | population-overlap | 1.09   | no       | 286    | 286 (100.0%)        | 2.242%       | 17.57%            | 55.88%         |

The one miss is in the held-out 2022 case. The stored tables do not name it. The
worst value of that case is City of London (9,200.4 against 11,615, 20.79%),
which is the likely one. This is not verified.

### Worst cases

The three worst values of each case and basis.

| Case                                | Basis      | Values    | Area                                         | Series and period       | Converted | Published | Error   |
| ----------------------------------- | ---------- | --------- | -------------------------------------------- | ----------------------- | --------- | --------- | ------- |
| regroup-ward-la-2023                | population | regrouped | Runnymede (E07000212)                        | age=24/sex=female, 2022 | 416.0     | 498       | 16.47%  |
| regroup-ward-la-2023                | population | regrouped | Lancaster (E07000121)                        | age=24/sex=male, 2022   | 717.0     | 827       | 13.30%  |
| regroup-ward-la-2023                | population | regrouped | Oxford (E07000178)                           | age=16/sex=female, 2022 | 868.0     | 989       | 12.23%  |
| regroup-ward-la-2026                | population | regrouped | Runnymede (E07000212)                        | age=24/sex=female, 2022 | 416.0     | 498       | 16.47%  |
| regroup-ward-la-2026                | population | regrouped | Lancaster (E07000121)                        | age=24/sex=male, 2022   | 717.0     | 827       | 13.30%  |
| regroup-ward-la-2026                | population | regrouped | Oxford (E07000178)                           | age=16/sex=female, 2022 | 868.0     | 989       | 12.23%  |
| split-ward-constituency-overlap     | population | split     | Birmingham Selly Oak (E14001099)             | all ages, 2022          | 111,349.1 | 109,874   | 1.34%   |
| split-ward-constituency-overlap     | population | split     | Liverpool Wavertree (E14001340)              | all ages, 2022          | 106,438.1 | 105,388   | 1.00%   |
| split-ward-constituency-overlap     | population | split     | Reading Central (E14001438)                  | all ages, 2022          | 117,980.3 | 116,859   | 0.96%   |
| split-ward-constituency-overlap     | households | split     | Earley and Woodley (E14001210)               | all ages, 2022          | 104,826.9 | 107,434   | 2.43%   |
| split-ward-constituency-overlap     | households | split     | Reading Central (E14001438)                  | all ages, 2022          | 119,591.8 | 116,859   | 2.34%   |
| split-ward-constituency-overlap     | households | split     | Brighton Kemptown and Peacehaven (E14001129) | all ages, 2022          | 97,221.7  | 96,034    | 1.24%   |
| split-ward-constituency-overlap     | dwellings  | split     | Rochester and Strood (E14001447)             | all ages, 2022          | 107,688.5 | 104,811   | 2.75%   |
| split-ward-constituency-overlap     | dwellings  | split     | Chatham and Aylesford (E14001157)            | all ages, 2022          | 104,012.8 | 106,459   | 2.30%   |
| split-ward-constituency-overlap     | dwellings  | split     | Earley and Woodley (E14001210)               | all ages, 2022          | 104,976.4 | 107,434   | 2.29%   |
| split-ward-constituency-overlap     | postcodes  | split     | Rochester and Strood (E14001447)             | all ages, 2022          | 111,254.5 | 104,811   | 6.15%   |
| split-ward-constituency-overlap     | postcodes  | split     | Chatham and Aylesford (E14001157)            | all ages, 2022          | 101,286.5 | 106,459   | 4.86%   |
| split-ward-constituency-overlap     | postcodes  | split     | Bracknell (E14001117)                        | all ages, 2022          | 99,725.7  | 102,980   | 3.16%   |
| split-ward-constituency-best-fit    | population | regrouped | Chesham and Amersham (E14001162)             | all ages, 2022          | 86,096.0  | 99,904    | 13.82%  |
| split-ward-constituency-best-fit    | population | regrouped | Wetherby and Easingwold (E14001582)          | all ages, 2022          | 80,506.0  | 92,325    | 12.80%  |
| split-ward-constituency-best-fit    | population | regrouped | Wellingborough and Rushden (E14001571)       | all ages, 2022          | 100,434.0 | 113,555   | 11.55%  |
| split-constituency-la               | population | split     | Isles of Scilly (E06000053)                  | all ages, 2021          | 2,043.2   | 2,271     | 10.03%  |
| split-constituency-la               | population | split     | Halton (E06000006)                           | all ages, 2021          | 124,169.2 | 128,570   | 3.42%   |
| split-constituency-la               | population | split     | Hertsmere (E07000098)                        | all ages, 2021          | 106,005.4 | 108,129   | 1.96%   |
| split-constituency-la               | households | split     | City of London (E09000001)                   | all ages, 2021          | 10,074.3  | 8,689     | 15.94%  |
| split-constituency-la               | households | split     | Isles of Scilly (E06000053)                  | all ages, 2021          | 2,075.6   | 2,271     | 8.61%   |
| split-constituency-la               | households | split     | Vale of White Horse (E07000180)              | all ages, 2021          | 148,317.9 | 139,400   | 6.40%   |
| split-constituency-la               | dwellings  | split     | City of London (E09000001)                   | all ages, 2021          | 10,620.9  | 8,689     | 22.23%  |
| split-constituency-la               | dwellings  | split     | South Hams (E07000044)                       | all ages, 2021          | 94,536.0  | 89,161    | 6.03%   |
| split-constituency-la               | dwellings  | split     | Oadby and Wigston (E07000135)                | all ages, 2021          | 54,745.5  | 57,788    | 5.26%   |
| split-constituency-la               | postcodes  | split     | City of London (E09000001)                   | all ages, 2021          | 13,483.1  | 8,689     | 55.17%  |
| split-constituency-la               | postcodes  | split     | South Hams (E07000044)                       | all ages, 2021          | 110,172.9 | 89,161    | 23.57%  |
| split-constituency-la               | postcodes  | split     | Isles of Scilly (E06000053)                  | all ages, 2021          | 1,823.8   | 2,271     | 19.69%  |
| split-constituency-la-2022          | population | regrouped | Coventry (E08000026)                         | all ages, 2022          | 355,600.0 | 351,434   | 1.19%   |
| split-constituency-la-2022          | population | regrouped | Portsmouth (E06000044)                       | all ages, 2022          | 208,420.0 | 209,599   | 0.56%   |
| split-constituency-la-2022          | population | regrouped | Wandsworth (E09000032)                       | all ages, 2022          | 329,035.0 | 330,447   | 0.43%   |
| split-constituency-la-2022          | population | split     | City of London (E09000001)                   | all ages, 2022          | 9,200.4   | 11,615    | 20.79%  |
| split-constituency-la-2022          | population | split     | Isles of Scilly (E06000053)                  | all ages, 2022          | 2,047.6   | 2,340     | 12.50%  |
| split-constituency-la-2022          | population | split     | Halton (E06000006)                           | all ages, 2022          | 124,605.3 | 129,449   | 3.74%   |
| chain-ward-constituency-la          | population | regrouped | Coventry (E08000026)                         | age=24/sex=male, 2022   | 3,233.0   | 2,939     | 10.00%  |
| chain-ward-constituency-la          | population | regrouped | Coventry (E08000026)                         | age=23/sex=male, 2022   | 3,462.0   | 3,172     | 9.14%   |
| chain-ward-constituency-la          | population | regrouped | Coventry (E08000026)                         | age=25/sex=male, 2022   | 3,085.0   | 2,827     | 9.13%   |
| chain-ward-constituency-la          | population | split     | Vale of Glamorgan (W06000014)                | age=20/sex=female, 2022 | 1,276.7   | 415       | 207.64% |
| chain-ward-constituency-la          | population | split     | Vale of White Horse (E07000180)              | age=20/sex=female, 2022 | 1,286.9   | 423       | 204.23% |
| chain-ward-constituency-la          | population | split     | Vale of White Horse (E07000180)              | age=19/sex=female, 2022 | 1,361.1   | 463       | 193.98% |
| chain-ward-constituency-2019-2024   | population | split     | Brent East (E14001122)                       | all ages, 2022          | 136,906.1 | 133,708   | 2.39%   |
| chain-ward-constituency-2019-2024   | population | split     | Worsley and Eccles (E14001598)               | all ages, 2022          | 110,171.7 | 107,900   | 2.11%   |
| chain-ward-constituency-2019-2024   | population | split     | Brent West (E14001123)                       | all ages, 2022          | 134,012.4 | 136,768   | 2.01%   |
| split-ward-constituency-age-persons | population | split     | Reading Central (E14001438)                  | age=19/sex=all, 2022    | 2,221.0   | 1,431     | 55.21%  |
| split-ward-constituency-age-persons | population | split     | Earley and Woodley (E14001210)               | age=19/sex=all, 2022    | 1,434.3   | 2,217     | 35.31%  |
| split-ward-constituency-age-persons | population | split     | Brighton Kemptown and Peacehaven (E14001129) | age=19/sex=all, 2022    | 2,386.1   | 1,764     | 35.26%  |
| split-ward-constituency-age-by-sex  | population | split     | Reading Central (E14001438)                  | age=19/sex=male, 2022   | 1,106.0   | 698       | 58.45%  |
| split-ward-constituency-age-by-sex  | population | split     | Reading Central (E14001438)                  | age=19/sex=female, 2022 | 1,115.0   | 733       | 52.11%  |
| split-ward-constituency-age-by-sex  | population | split     | Brighton Kemptown and Peacehaven (E14001129) | age=19/sex=male, 2022   | 1,031.4   | 742       | 39.01%  |

## What the atlas converts

Every published series of a measure whose rule is not `refuse` is offered each
of eight standard releases it is not already on:

| Standard release                           | Converted series | Values    |
| ------------------------------------------ | ---------------- | --------- |
| `localAuthority:2026-05-uk-bgc`            | 3,195            | 1,659,347 |
| `ward:2026-05-uk-bgc`                      | 1,027            | 1,973,159 |
| `constituency:2024-07-uk-bgc`              | 1,107            | 204,043   |
| `lsoa:2021-12-ew-bgc-v5`                   | 2                | 33,768    |
| `countyAndUnitaryAuthority:2025-12-uk-bgc` | 3,611            | 1,608,486 |
| `itl3:2025-01-uk-bgc-v2`                   | 3,677            | 1,254,014 |
| `itl2:2025-01-uk-bgc`                      | 2,189            | 259,279   |
| `itl1:2025-01-uk-bgc`                      | 1,078            | 56,232    |

That is 15,886 converted series and 7,048,328 values, 7,020,729 derived and
27,599 estimated, beside the 4,454
published series. The full table of what was converted from each source is in
`data/build/converted-series/converted-series.md`, written by the
`converted-series` stage.

### Population on every release

Population is also converted onto every other ward, local authority and
constituency release (task 41), by `planPopulationReleases` in the same
module. Each entry adds the persons of every single year of age into one total
per area before converting it, so a release holds the total, not the 91 ages.
The total is split on population, the backtested pair, over at most
`MAX_CHAIN_HOPS` crosswalks, and keeps the error model's bounds on every split
value. The finest source is tried first (`population` on wards, then
`population-uk` on authorities, then `population-constituency`), and a coarser
one is skipped as `better-route` where the finer ones already reach every year
it holds. A period the target publishes itself is never converted onto it.

The exception is the 2022 ward estimates (`population` on the 2023-12 wards).
A ward made of whole published wards keeps their sum on every ward release,
ahead of the small areas, because an LSOA is placed whole in the ward that
fits it best and the sum can miss the published count by a wide margin: before
this, 3,340 of 6,501 unchanged wards on 2026-05 were more than 5% away and 889
more than 20%. The small areas still fill the wards that need a split. On the
2026-05 wards the ward estimates are held for whole wards only.

The other years still come from small areas, so taken as they are a ward's
series would jump into and out of 2022. `writeScaledWards`
(`pipeline/src/conversion/scaledWards.ts`) removes that. For each ward made of
whole published wards it divides the 2022 ward count by the 2022 sum of the
ward's small areas, and multiplies every other small-area year by the result.
2022 itself stays the published count. The scaled years are model
`ward-scaled`, status 2 (estimated), and rank ahead of the plain sums.

- The factor runs from 0.31 to 2.65 on the 2026-05 wards. The model assumes the
  part of a ward its small areas miss, or wrongly include, changed at the same
  rate as the part they catch.
- The bounds are 5% either side one year from 2022, and 0.5 points wider for
  each further year.
- The IMD 2025 population on the 2026-05 wards is scaled by the same factor. It
  is the only 2025 value and comes from the same small areas, but counts people
  in mid-2022, so 2024 to 2025 is not a real year of change.
- Not scaled: wards that need a split, which take every year from small areas
  (885 on 2026-05), Scottish wards, which come from data zones (355), and the
  IMD 2015 population, which is on 2011 LSOAs.
- The unscaled `population-lsoa` series are still held beside the scaled ones.

Checked against ONS's own ward counts, which the atlas does not load:

| Year     | Wards | Method         | Median error | Over 5%     | Over 20%    |
| -------- | ----- | -------------- | ------------ | ----------- | ----------- |
| Mid-2021 | 6,501 | Small-area sum | 5.28%        | 3,338       | 878         |
| Mid-2021 | 6,501 | 2022 unchanged | 0.99%        | 308         | 9           |
| Mid-2021 | 6,501 | Scaled         | 0.49%        | 55          | 2           |
| Mid-2020 | 3,346 | Small-area sum | 6.47%        | 1,882       | 539         |
| Mid-2020 | 3,346 | 2022 unchanged | 3.35%        | not counted | not counted |
| Mid-2020 | 3,346 | Scaled         | 2.64%        | 838         | 74          |

The mid-2020 ward counts were made before the 2021 census and never revised,
so part of that row's error is theirs.

On the 2026-05 wards, 6,667 change source going into 2022 and again coming out
of it. Among them 283 and 285 now move by more than 5%, and 5 and 2 by more
than 20%. Across all 7,907 wards the two changes are like any other year: 317
and 331 over 5%, against 119 to 330 in the other years to 2024.
`v_area_period_change` still marks them with `source_changed = 1`, because the
values come from different datasets.

| Target                                         | Series | Years        | Values |
| ---------------------------------------------- | ------ | ------------ | ------ |
| Authorities 2023-05 to 2025-12 (5 releases)    | 10     | 2011 to 2024 | 26,850 |
| Authorities 2011-12 to 2022-12 (10 releases)   | 10     | 2022         | 2,132  |
| Wards 2011-12 to 2025-12 (15 releases)         | 15     | 2022         | 79,461 |
| Constituencies 2015-12 to 2022-12 (8 releases) | 8      | 2022         | 4,553  |

That is 43 series and 112,996 values, of which 3,346 are split and carry
bounds, with 55,446 gaps (52,902 `not-carried`, 1,298 `unmeasured-split`, 914
`missing-input`, 332 `no-weight`) and an exact share from 0.88 to 1 (mean
0.978). The atlas grows by 4,059,136 bytes (0.39%).
Step 2 adds the official small-area totals as sources, tried before the
others for their nation: `population-lsoa` (England and Wales),
`population-data-zone-scotland` and `population-data-zone-ni`. They add 6
LSOA series (26,712 values, every year 2011 to 2024 on the authorities from
2023-05), 41 Scottish data zone series (82,008 values on wards, constituencies
and authorities, 2011 to 2024) and 3 Northern Ireland series (132 values on
the 2025 and 2026 authorities, 2021 to 2024). Where a finer source reaches a
year, the coarser one is skipped, so some step 1 series give way to them. The
atlas grows by a further 15,491,072 bytes (1.50%), mostly the published
small-area values. What is still out of reach is in
[data gaps](data-gaps.md#3-population-on-every-release).

### How a route is chosen

The planner (`pipeline/src/conversion/standardPlan.ts`) takes each published
(dataset, measure, release) group and each standard release, and looks for a
chain of crosswalks of at most seven hops between them, or one more than the
shortest chain where that is longer. Of the routes found it
keeps the one that fills the most areas of the target, then the one with the
fewest hops that split a value, then the fewest hops, then the first by key, so
the choice does not move between builds. Filling comes first because a lookup of
England and Wales splits nothing while it leaves Scotland and Northern Ireland
empty. A hop
is judged by the areas it carries, not by its method: a population overlap that
happens to place every area whole splits nothing, and counts the same as a
containment. The
planner only writes routes that regroup whole areas, so no generated series
holds an estimated value. An estimated split is converted only where
`convertedPlan.ts` pins it with `estimates: true`, and two pinned entries do, beside the population totals above: the
constituency population total split onto authorities, and the ward population by
single year of age, for persons, split onto constituencies. A pinned entry
replaces the generated one for the same source and target and may carry a note
or a filter on the breakdowns kept.

### Weight basis

Each series records the basis its splits would use. The order, in
`pipeline/src/conversion/weightBasis.ts`:

1. The basis of the measure's subject: households for a count of households or
   a measure of them, dwellings for housing stock, meters and premises,
   population for people.
2. Population.
3. Households, then dwellings, then postcodes.

The first basis whose route has a weight for every source is taken. If none
does, the one that leaves the fewest sources without a weight. Land area is the
subject of a few measures but is never a conversion basis, because a measure is
not spread by area, so those fall to population. A whole-area regrouping is the
same on every basis, so for an exact series the basis is a record of what a
split would have used. Of the 1,023 series, 968 name population, 42 households
and 13 dwellings.

### Quality score

Two numbers per converted series, stored in `series_conversion`:

- `exact_share`, from 0 to 1: one minus the part of the series that comes from
  an estimated split. It is `1 - sum(min(estimated, |value|)) / sum(|value|)`
  over the series' values, where `estimated` is the part of a value that was
  apportioned by a weight, clamped to the size of the value. It is 1 when the
  total is 0. A series that only regroups whole areas scores 1.
- `coverage`, from 0 to 1: the target areas and periods that hold a value over
  those plus every gap, including a source area that no crosswalk carries
  (`not-carried`). It counts areas, not value, so a changed ward dropped by a
  continuity crosswalk lowers it as an empty target does. A source area in a
  nation the target release does not cover (a Scottish authority on an
  England and Wales target) is not counted. An empty series scores 0.

`exact` is 1 where no value was estimated. The score describes the value, not
its error: the bounds on an estimated value are in the section on bounds above.

One series scores under 1 on `exact_share`, 0.61, the constituency population
split onto authorities; the other 1,092 score 1. On `coverage`, 400 score 1, 3 score
0.9 to under 1, 128 score 0.5 to under 0.9, and 562 score under 0.5. The low
group is mostly authority series from older releases, where only the
authorities that have not changed since carry (379 series), and constituency
series (170), where a constituency holds a value only if it is made of whole
wards or areas. Ward series from 2023 score 0.5 to 0.9 because the wards that
changed since are not carried. Filter on `coverage` to leave them out.

The one estimated series, `population-constituency/population>la`, is pinned in
`convertedPlan.ts` with `estimates: true`. The published authority figure
(`population-uk`) is the better one wherever it exists, so this series is kept
as the working proof of the estimated path and for its bounds. Of its 572
values, the published authority population sits inside the bounds in 571. The
median difference to it is 0.23%, the 95th percentile 1.1% and the largest
20.8% (a small authority, where the bounds are wide). The built-atlas test
checks this at 99% or better.

A series that scores 1 on `coverage` and is summed keeps the total of its
source. The built-atlas test checks this for every such series, and checks that
a rebuilt ratio across the 2023 Cumbria merger is the sum of its parts over the
sum of its households, not the mean of its published rates.

### What is left out

Each offered pair that did not become a series is in `conversion_skip`, with
the number of published series it would have been:

| Reason                | Series | Meaning                                                                |
| --------------------- | ------ | ---------------------------------------------------------------------- |
| `no-route`            | 3,375  | No chain of at most seven crosswalks reaches the target.               |
| `refused-measure`     | 1,242  | The measure's rule is `refuse`. `measure_conversion` gives the reason. |
| `no-values`           | 79     | The route splits every value, and a split of this measure is refused.  |
| `published-on-target` | 53     | The target release already holds the series for every period it has.   |
| `missing-component`   | 22     | A ratio lacks its numerator, denominator or a weighted mean's weight.  |
| `better-route`        | 90     | Another source holds every value for the same area and period.         |
| `residual`            | 40     | The few areas left over from a release 20 times larger with no route.  |

A count is per offered source and target, so one published series offered eight
releases can appear under more than one reason.

### One converted value for each area and period

A dataset published on several source releases (councils and constituencies, or
several council editions) is converted from each of them, and two sources can
reach the same target area and period by different routes with different
values. For each dataset, measure, members, target release, area and period one
value is kept, from the best source: one on the target's geography (regrouping
beats splitting), then the higher exact share, the higher coverage, the newer
source release, and the series key. Sources that cover different periods both
stay. A source that loses every value is left out as `better-route`. One that
loses only some keeps the rest, and each value it lost is a row in `series_gap`
with the reason `better-route`. The build fails if two converted values remain
for one key.

### Checks kept from the earlier plan

- **Weighted means onto the 2026 authorities.** School measures (grade 4 and
  grade 5 in English and maths, attainment 8) over key stage 4 pupils, and
  broadband availability and mobile premises coverage over premises, are
  rebuilt as the sum of mean times weight over the sum of the weights. On the
  8,968 values whose authority code is the same on both releases, the rebuilt
  mean equals the published one to within floating point (largest difference
  1.4e-14). No authority that merged has a published mean on both sides, so the
  rebuild across a merge has not been checked against a published figure.
- **Fuel poverty, LSOA to authority.** The two counts are summed and the rate is
  rebuilt from them. The same rebuild on the source LSOAs matched the published
  rate on all 33,755, with a largest difference of 0.0000.
- **Census 2021 usual residents and households, LSOA to authority.** Exact sums,
  subject to the noise floor above.
- **Ward population onto 2026 wards.** Only wards whose boundary has not
  changed. All series are single years of age, which are never split.

## What is carried or refused

| Rule    | Measures |
| ------- | -------- |
| sum     | 45       |
| rebuild | 10       |
| carry   | 30       |
| refuse  | 12       |

| Not combined because                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Measures                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An average score from the adult social care users' survey. The number of respondents each area's score was averaged over is not held. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                          | 1: social-care-quality-of-life                                                                  |
| A weighted mean can only be recombined with the weights it was taken over, and no weight series is linked to the measure. Weighted by where people live within the area. The gridded population it was weighted by is not held. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                | 2: pm25-population-weighted, pm25-population-weighted-anthropogenic                             |
| A ratio of children in low income families to children under 16. The numerator is held, but the count of children under 16 is not held as a measure. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                           | 1: children-in-relative-low-income-rate                                                         |
| A ratio of claimants to residents aged 16 to 64. A rate is not converted from its parts: the atlas rebuilds it after conversion, as a derived series, on each release that holds the claimants and single years of age (pipeline/src/storage/countRates.ts). It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.   | 1: claimant-rate                                                                                |
| A weighted mean can only be recombined with the weights it was taken over, and no weight series is linked to the measure. An average of the Band D charge in the area. The number of properties it was averaged over is not held. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                              | 1: band-d-council-tax                                                                           |
| The lead of the winning candidate over the runner-up in one contest. It has no meaning for other areas. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                        | 1: majority                                                                                     |
| A category cannot be added or averaged, and the largest part of an area need not decide the whole.                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 1: source-winning-party                                                                         |
| Per 1,000 households on the publisher's own household estimate. The source table carries that household count, but it is not published as a measure, so the numerator is held and the denominator is not. Another household count would give a different rate. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap. | 1: households-in-temporary-accommodation-rate                                                   |
| A median of a whole is not a function of the medians of its parts. It needs the distribution underneath, which is not held. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                    | 1: house-price-median                                                                           |
| A mean over the sales in the year. The number of sales is not held. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                                                            | 1: house-price-mean                                                                             |
| The publisher's ratio of the median price of existing dwellings to median gross annual residence-based earnings. A ratio of two medians cannot be rebuilt for other areas, and neither median is held with the sales or workers behind it. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                     | 1: house-price-to-earnings-ratio                                                                |
| A score, decile or ratio computed by its publisher for the areas it was published on. Its inputs are not held, so it cannot be computed again for other areas.                                                                                                                                                                                                                                                                                                                                                                                           | 7: imd-score, imd-decile, imd-domain-score, simd-quintile, simd-decile, wimd-score, wimd-decile |
| A rank orders the areas of one release against each other. It has no meaning for any other set of areas.                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 4: imd-rank, nimdm-rank, simd-rank, wimd-rank                                                   |
| The measure is declared as not additive (by-dimension, aggregation none), and no other method is held for it. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                  | 2: gross-annual-pay, gross-hourly-pay                                                           |
| A change between two years of a published pay figure. Both years' underlying figures and their weights are not held. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                           | 2: gross-annual-pay-change, gross-hourly-pay-change                                             |
| Computed from each area's mortality by age. Those rates are not held, so areas cannot be combined. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                                                             | 1: life-expectancy                                                                              |
| Computed from each area's mortality and health by age. Those are not held, so areas cannot be combined. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                                                        | 1: healthy-life-expectancy                                                                      |
| A weighted mean can only be recombined with the weights it was taken over, and no weight series is linked to the measure. A percentage of the area's land. The area it is a percentage of is not held beside it. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                               | 1: mobile-area-coverage                                                                         |
| A percentage of the children measured. The number measured is not held. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                                                                                        | 2: reception-excess-weight, year-6-excess-weight                                                |
| A survey estimate for adults. The sample or population it was taken over is not held. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                                                                          | 3: adult-excess-weight, physically-active-adults, smoking-prevalence                            |
| An age-standardised rate. Combining areas needs deaths and population by age, which are not held. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                                                                                              | 1: preventable-mortality                                                                        |
| A weighted mean can only be recombined with the weights it was taken over, and no weight series is linked to the measure. Averaged over the pupils with a key stage 2 result. That count is not published here. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                | 1: progress-8                                                                                   |
| A difference between two pupil groups' rates. The size of each group is not held. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                                              | 1: gcse-english-maths-grade-4-gap                                                               |
| A model-based rate over the economically active aged 16 and over. The economically active count is not held, and a rate from a model is not the ratio of two held counts. It is carried unchanged where one area of the source release is the whole of one target area. Where several whole areas make up a target, it is estimated as their mean weighted by residents, bounded by the smallest and largest of them. A target that takes part of an area is a gap.                                                                                      | 1: unemployment-rate                                                                            |
| The half-width of a model-based confidence interval. Intervals do not add or average across areas. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                             | 1: unemployment-rate-interval                                                                   |
| The half-width of a confidence interval around a count. Intervals do not add across areas. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                                     | 1: unemployed-people-interval                                                                   |
| A difference between two elections' vote shares. The valid votes behind each are not held beside it. It is carried unchanged where one area of the source release is the whole of one target area, and is a gap anywhere else.                                                                                                                                                                                                                                                                                                                           | 1: party-vote-share-change                                                                      |

Beyond whole measures, a conversion is refused value by value when:

- the value would be split and the measure is neither a total population nor
  population by single year of age, on the population basis (`unmeasured-split`);
- the series is a breakdown other than population by single year of age, such
  as a sex or an age and sex group, and would be split;
- a rebuilt ratio would need a split numerator or denominator;
- any source area feeding the target has no observed value;
- the route would need a best-fit edge that straddles.

## Known limits

- **Northern Ireland.** There are no postcodes or small-area counts for
  Northern Ireland in the weights, so nothing there can be split on any basis.
  Only exact regrouping works. No backtest case has a truth in Northern Ireland,
  so nothing here measures a conversion there.
- **Scotland.** The weights hold Scottish residents and households, but every
  split case here has its truth in England and Wales, because ward and
  constituency population are held for England and Wales only. The factors are
  untested on Scottish areas.
- **Scottish dwellings.** There is no dwelling count for Scotland, so the
  `dwellings` basis covers England and Wales only. No converted series uses it.
- **Three authorities are carried by a second crosswalk.** Between the
  `2025-05-uk-bgc-v2` and `2025-12-uk-bgc` releases the extents of Cumberland
  (E06000063), Westmorland and Furness (E06000064) and Lancaster (E07000121)
  moved, so the extent continuity crosswalk rightly has no edge for them. No
  postcode changed authority, so a postcode overlap crosswalk on the same hop
  carries each whole. An earlier run left them out of every authority series.
- **A rebuilt weighted mean has no backtest.** No school, broadband or mobile
  mean is published on two sets of authorities that differ by a merge, so
  nothing measures the rebuild where it does more than carry a value. It is
  exact arithmetic on the published means and weights, and a published mean is
  itself rounded.
- **963 wards are not carried onto the 2026 wards**, because their boundary
  changed and a ward series by age cannot be split.
- **One fit per method and measure class.** Each error factor comes from one
  case, and is the largest error seen in it, not a percentile. One extreme
  value sets the width for every value. The age factor is 6.90 because of
  students at age 19, so the 12.08% median half width is mostly spent on ages
  that did not need it, and the widest bound is 157.47% of its value (88
  values have a lower bound of 0). The fit and the first check use the same
  values. Only the 2019 chain, the 2022 authority case and the male and female
  age series are held out.
- **The age hold-out is the same places and the same year.** The male and
  female series are different values but share the constituencies and the 2022
  date of the persons fit, so they test the bounds less than the 2022 authority
  case does. Ward population is held for 2022 only, so no year is held out.
  Only persons are converted, and a male or female series is not.
- **The bounds are wide.** On the held-out 2019 chain the median half width is
  23.69% against a median error of 0.165%, and by single year of age 12.08%
  against 0.293%. 92 converted series carry them in the atlas: the 91 ages of
  persons on constituencies (27,027 values), and the constituency population
  split onto authorities (572 values).
- **The bounds are not a confidence interval.** They are a largest seen error,
  scaled. One held-out value in 286 fell outside them.
- **The weights are from one moment.** Residents and households are from the
  2021 and 2022 censuses and postcodes from August 2026. The held-out 2022 case
  is one year away. Nothing measures a split of a figure far from 2021.
- **Only population has been backtested on a split.** The total, and single
  years of age for persons on wards to constituencies. No other additive
  measure (jobs, emissions, energy use, pupils) has a published truth on two
  overlapping sets of areas here, so none is ever split. They do not need one:
  the plan converts them by exact regrouping of authorities. Splits still
  withheld for want of a measured factor are 61,800 values, among them the
  1,638 ward to authority 2026 values of a route that mixes two methods and the
  Welsh index of multiple deprivation.
- **Units are carried as published.** Some sources are in thousands
  (`ghg-population`, the meter counts). A sum keeps the unit.
- **Fuel poverty is itself modelled** by its publisher, and covers England
  only. The converted series is an exact regrouping of a modelled figure.
- **Size.** The converted series add about 1.4 million observations. The built
  atlas is 978 MB.
