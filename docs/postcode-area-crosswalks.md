# Postcode district and sector crosswalks

The crosswalks apportion counts from a postcode district such as `SW1A` or
a sector such as `SW1A 1` onto a named release of wards, Westminster
constituencies or local authorities. They use point placements, so they
describe where postcodes or estimated residents are distributed.

## Postcode vintage and coverage

Each source geography (`postcodeDistrict` or `postcodeSector`) has a
release named for the latest held ONS Postcode Directory (ONSPD) used by the
weight atoms, for example `2026-08-gb-onspd`. Membership uses the outward
code and, for a sector, the first digit of the inward code. A unit counts
if the directory lists it as live (blank termination month), small-user,
with a grid reference and a census output area in England, Wales or
Scotland. Small-user postcodes are a proxy for residential delivery points.
Some cover small businesses as well.

Every target vintage uses that same source snapshot. For instance, a ward
release from 2011 describes where the August 2026 postcode cohort falls under
the 2011 outlines. The pipeline has one current set of postcode atoms and
held locations. The directory also has introduction and termination months,
but a postcode's former grid reference and termination history can disappear
when Royal Mail reuses it. Historical live cohorts, old sector splits and
recodes, and changes in postcode locations are outside this product. Changing
the input ONSPD edition changes the source release id.

Targets are the held ward, Westminster constituency and local-authority
releases with geometry available to the placement pipeline. United Kingdom
releases have England, Wales and Scotland coverage where those areas are
present in the target edition. England-and-Wales and other subnational
releases only have overlaps where their own boundaries allow them. Northern
Ireland has no postcode atoms. Output-area centroid atoms without a qualifying
postcode have no district or sector.

## Bases and storage

- **`postcodes`** counts qualifying live small-user unit postcodes.
- **`population`** sums the estimates carried by those units in the atlas
  weight atoms. An output area's census count is shared equally among its
  postcode atoms. Counts are Census 2021 usual residents for England and Wales
  and Census 2022 usual residents for Scotland. The estimates use those
  census totals even when the postcode snapshot or target boundaries are newer
  or older.

Each unit is assigned through the existing atom placement for the target
release. Ambiguous and missing placements are left out of the overlap.
One crosswalk per source geography and target release holds both bases.
Its `weighting.bases` lists them, each source record carries the code's
estimated residents as `source.population`, and each target carries its
`weight`, `overlap`, `sourceShare` and `targetShare` per basis under
`bases`. A target appears if it has a positive overlap on either basis, and
holds only the bases it overlaps on. `weight` is the overlap divided by the
sum of placed overlaps for that code and basis, so it sums to 1 over the
targets that carry the basis. A code with no positive placed overlap on a
basis has no target carrying it. `sourceShare` is the overlap's share of the
code's entire qualifying cohort, so its sum is the share placed on the
release. Use `sourceShare` to allocate only the fraction represented by the
published target, especially with subnational releases. `targetShare` uses
the target's whole placed atom measure as the denominator, including any
output-area centroid atoms for the population basis.

The relationships have method `postcode-area-overlap` in `crosswalk`.
The standard `area`, `area_release`, `area_version` and `crosswalk`
registries assign their ids. `crosswalk.weighting` lists the bases and
`crosswalk_weight` stores one row per edge and basis, with weight, overlap
and shares, joined through `crosswalk_edge`. The target placement input is recorded in the crosswalk
provenance. The ONSPD files and, for the population basis, the census counts
are recorded in `crosswalk_count_source`. The standard crosswalk listing,
detail and records routes expose both bases. The detail and records routes
also take `basis=postcodes` or `basis=population`, which serves one basis in
the shape of the per-basis crosswalks earlier releases published: each source
with its `coverage` (the sum of its `sourceShare`), and each target with its
`weight`, its overlap as `postcodes` or `population`, and its shares. Sources
with no target on that basis are left out. Those crosswalks' ids, the merged
id followed by `-by-postcodes` or `-by-population`, still resolve to the
same view. Supplied-count conversion and
relationship path discovery are follow-ups.

Example records request for a sector on a named ward release:

```text
/v1/crosswalks/postcode-sector-2026-08-gb-onspd-to-ward-2026-05-uk-bgc/records?source=SW1A%201
```

## Measured August 2026 snapshot

The build used 1,677,199 postcode atoms, with 127 additional output-area
centroid atoms left out of postcode membership. The area inventories contain
2,738 districts and 9,602 sectors. The build produced 90 crosswalks across
17 ward, 9 Westminster constituency and 19 local-authority releases, with
two crosswalks per target release (one per source geography), each holding
both bases.

For the postcode basis, the three releases below each had at least one
placement for every source code. The split counts were the same on the
population basis for these releases.

| Target release                              | Districts split |  Sectors split |
| ------------------------------------------- | --------------: | -------------: |
| Wards `2026-05-uk-bgc`                      |  2,490 (90.94%) | 7,934 (82.63%) |
| Westminster constituencies `2024-07-uk-bgc` |  1,817 (66.36%) | 3,670 (38.22%) |
| Local authorities `2026-05-uk-bgc`          |  1,297 (47.37%) | 2,237 (23.30%) |

## Licences

The [ONS Postcode Directory User Guide](https://www.data.gov.uk/dataset/7db631f2-d9bb-4579-91ec-77e2f5154685/ons-postcode-directory-august-2026-user-guide)
describes the directory's terms. ONS makes the GB postcode product available
under the Open Government Licence v3.0, with attribution to ONS and notices
for Royal Mail and Ordnance Survey copyright and database rights. The
crosswalks use that permitted source and retain those notices in the source
record. They contain aggregate counts and shares and use no separately
licensed Royal Mail address data. Northern Ireland `BT` rows are excluded
from the source and the product because the LPS terms require separate
permission for commercial use. They are absent from the public API and
distributed modules. See [Data licences](../DATA-LICENCES.md).
