# Planned boundary releases

A planned release holds boundaries that a made order has fixed but that the
statistical publisher (ONS) has not yet released. It lets a series be read on
councils that do not exist yet. It is never the current, latest or default
release: it is reached only by naming it, for example
`on=localAuthority/2027-04-en-planned`.

Planned releases are declared in
`packages/geography/src/plannedBoundaryReleases.ts`. The boundary registry
build appends each one with `status: "planned"` and its `legislation`, but only
when the published release it merges (`basedOn`) is registered.

## Only made orders

A release is declared only from an order that has been made and is published
on legislation.gov.uk. Draft orders, consultations, proposals and announcements
do not qualify. The release carries the citation in `legislation` (title, SI
number, URL, date made, date the new areas take effect), and the API returns it
in the release's metadata.

## Surrey, April 2027

`localAuthority/2027-04-en-planned`

- Order: The Surrey (Structural Changes) Order 2026, SI 2026/264,
  <https://www.legislation.gov.uk/uksi/2026/264/contents/made>
- Made 9 March 2026 and in force from 10 March 2026. The new councils sit as
  shadow authorities until 1 April 2027, when they become local authorities
  and the county and its eleven districts are abolished.
- Article 2 lists each council's districts; articles 4 and 5 constitute East
  and West Surrey from them. No district is split.
- Based on `localAuthority/2026-05-uk-bgc`.

| Provisional code      | Council     | Article | Districts merged (May 2026 codes)                                                                                            |
| --------------------- | ----------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `PLANNED-EAST-SURREY` | East Surrey | 4       | E07000207 Elmbridge, E07000208 Epsom and Ewell, E07000210 Mole Valley, E07000211 Reigate and Banstead, E07000215 Tandridge   |
| `PLANNED-WEST-SURREY` | West Surrey | 5       | E07000209 Guildford, E07000212 Runnymede, E07000213 Spelthorne, E07000214 Surrey Heath, E07000216 Waverley, E07000217 Woking |

Each district goes to exactly one new council, whole, so each council is the
union of its members' May 2026 areas.

### Only the new councils

The release holds the two new councils and nothing else. Every other council
in England is unchanged by this order and is already in `2026-05-uk-bgc`
under its real code. Copying them into the planned release would:

- make it look like a full edition, so a date or "latest" lookup could take
  it as the newest release of `localAuthority`;
- duplicate every other council's values under a release that is not
  published, with no new information;
- put councils in a release whose ONS codes and boundaries are not known,
  since other reorganisations due in 2027 or 2028 may change them.

To read the whole country in April 2027, use `2026-05-uk-bgc` for everything
outside Surrey and the planned release for Surrey.

### Provisional codes

The codes start with `PLANNED-` (`PLANNED_AREA_CODE_PREFIX`), so they can
never be mistaken for an ONS GSS code (`E06000001` and similar). They are
the atlas's own and will be replaced: see [Retiring a planned
release](#retiring-a-planned-release).

The release has no geometry. Like the postcode releases, its map and
geometry resources say it is unavailable. Its areas have no place pages and
are not in the place or area search indexes.

## Crosswalk

`local-authority-2026-05-uk-bgc-to-local-authority-2027-04-en-planned-official-lookup`
is built from the order itself (`pipeline/src/geographies/plannedBoundaries.ts`):

- method `official-lookup`, quality `publisher-supplied`, weighting not
  applicable;
- 11 records, one for each merged district, each to one council with weight 1
  (change `merged`);
- its provenance input is the legislation URL;
- both endpoints are checked against the compiled areas, so the build fails if
  a member district is missing from `2026-05-uk-bgc`.

Districts the order leaves alone are not listed, since the planned release
does not hold them.

### Chains and older releases

Planned releases are left out of `crosswalk_chain` and of the
`boundary_release_edition` view. A chain runs from each old release to the
current one, and the planned release must not become that current release.
Area change events and their extent also ignore planned releases, so a
district still in office is never shown as abolished.

The converted-series planner builds its own routes over the crosswalks, so
older district releases still reach the planned councils through
`2026-05-uk-bgc` (for example `2021-12-uk-bgc` → … → `2026-05-uk-bgc` →
`2027-04-en-planned`). Each hop keeps its own exactness. The last hop is
always exact. As that hop lies past the release the planned one is based on,
a planned target may take one hop more than a standard release.

## Converted series

`runConvertedSeries` offers each planned release as an extra conversion
target (`plannedReleases` in `pipeline/src/conversion/standardPlan.ts`). It
is not one of the `STANDARD_RELEASES`. A district series becomes a council
series by summing its members, or by rebuilding a rate from its summed
parts. Against the full local data at the time of writing:

| Outcome                   | Count |
| ------------------------- | ----- |
| Converted series          | 741   |
| — by sum                  | 726   |
| — by rebuild              | 15    |
| — exact                   | 741   |
| Regrouped values          | 9,760 |
| Estimated values          | 0     |
| Gap values, missing input | 20    |

A planned release holds only the councils its order creates, so its plan
entries are marked `partialTarget`. A district outside Surrey then lies outside
the target and is not counted as a `not-carried` gap. Before that change every
other council in every period was counted, 1,598,739 gap values in all. Areas
an earlier step of a route drops are still reported as `not-carried`.

Series that are not converted, by reason:

| Reason            | Series |
| ----------------- | ------ |
| no-route          | 595    |
| no-values         | 2,983  |
| better-route      | 80     |
| refused-measure   | 44     |
| missing-component | 11     |

County-only measures cannot become council values: Surrey county is a
`countyAndUnitaryAuthority` area, and no crosswalk splits it into the two
councils. These are among the no-route skips: 20 groups, 77 series. They
are left as gaps, not estimated.

For example, `business-activity/enterprises` gives East Surrey 28,940 and
West Surrey 32,930, each the exact sum of its districts.

## Where a planned release is kept out

| Place                                   | How                                                                                                 |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Registry selection                      | `isSelectableBoundaryRelease`, `newestBoundaryRelease` and `selectReleaseForDate` skip it           |
| API `latest` and date lookups           | `localAuthority/latest` resolves through `selectReleaseForDate`; canonical requests skip it         |
| API metadata                            | The release lists `status: "planned"` and its `legislation`                                         |
| `area_release` and edition intervals    | `planned` column; `boundary_release_edition` ignores planned rows                                   |
| Crosswalk chains and area change extent | Both read releases `WHERE NOT planned`                                                              |
| Place profiles                          | `placeReleasesOf` leaves it out of a geography's releases, so it never covers or ends a district    |
| Place and area search indexes           | Planned areas are not indexed                                                                       |
| `/fix`                                  | `releasesOf` and `latestRelease` never offer it or update codes to it                               |
| Docs release lists                      | `releasesForGeography` leaves it out                                                                |
| Map, gazetteer and static tables        | Built from `BOUNDARY_CATALOG` and `ATLAS_BOUNDARY_VINTAGES`, which never hold it (pinned by a test) |
| Rankings and measure sources            | Built from the map definitions, which name only static boundary vintages                            |
| Standard converted releases             | Not in `STANDARD_RELEASES` (pinned by a test)                                                       |

## Retiring a planned release

When ONS publishes the boundaries the order made (for Surrey, expect a
`localAuthority` release dated 2027, such as `2027-05-uk-bgc`):

1. **Check the membership.** Load the ONS release and the ONS lookup from the
   old districts to the new councils. Each new council must be exactly the
   union of the members listed above, with nothing added and nothing missing.
   If it differs, stop and correct the planned release first. A later order
   may have changed it.
2. **Deprecate the planned release.** Add an entry to
   `packages/geography/src/boundaryReleaseDeprecations.ts` naming the ONS
   release as its replacement:

    ```ts
    "localAuthority/2027-04-en-planned": {
    	deprecated: "<date of this change>",
    	sunset: "<a date at least one release cycle later>",
    	replacedBy: "<the ONS release id>",
    	reason: "Planned from SI 2026/264 before ONS published the councils. <the ONS release id> is the publisher's release, with official codes and boundaries.",
    },
    ```

3. **Map the provisional codes to the official ones.** Record each
   `PLANNED-` code against the ONS code the publisher gave that council (an
   `E06…` code). Use this mapping wherever a provisional code was given out,
   such as saved requests or exported files. The conversion target moves to
   the ONS release through its own crosswalks.
4. **Remove it after the sunset.** Once the sunset date has passed, delete the
   entry from `PLANNED_BOUNDARY_RELEASES`, along with its deprecation. Then
   handle its ids as for any removed release: `pnpm ids check` reports the
   release, area and crosswalk ids that must be retired.
