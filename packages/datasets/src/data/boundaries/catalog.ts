import type { PropertyKeys } from "../../types/geometry.ts";

/** The countries a release draws. */
export type BoundaryExtent = "uk" | "gb" | "ew" | "en" | "w" | "sc" | "ni";

/**
 * One published boundary release.
 *
 * `id` is the folder it occupies under `data/source/boundaries/<geography>/` and its
 * identity everywhere else. It leads with the publication date so string order
 * is chronological, and it carries the month because ONS republishes a
 * geography more than once a year, May and December 2023 wards are different
 * files, and only the May one names each ward's local authority.
 */
type BoundaryRelease = {
	id: string;
	year: number;
	/** 1–12. Omitted when the publisher dates a release to the year alone. */
	month?: number;
	extent: BoundaryExtent;
	/**
	 * The properties this release's features carry, read off the file rather
	 * than shared across the geography. Sharing them is how the Dec 2020 ward
	 * and Dec 2015 constituency assets came to be compiled with every property
	 * stripped: the geography's key list did not happen to mention WD20CD, and
	 * spelled pcon15cd in the wrong case, and nothing could notice.
	 */
	codeKey: PropertyKeys;
	nameKey: string;
	/** The containing area's code, for the releases that publish one. */
	parentCodeKey?: PropertyKeys;
	/** The served asset. Absent for a release held but not yet compiled. */
	asset?: string;
	/** Why this source release is intentionally not served. */
	holdReason?: string;
};

type BoundaryProperties = {
	code: readonly PropertyKeys[];
	name: readonly string[];
	parentCode?: readonly PropertyKeys[];
};

type BoundaryFamily = {
	/** Newest first. */
	releases: readonly BoundaryRelease[];
	/** Years served by another year's release, because the areas did not change. */
	aliases?: Readonly<Record<number, string>>;
	/**
	 * Code and name spellings no release here uses, but an uploaded file might.
	 * Kept out of `releases` so a release always describes exactly one file.
	 */
	alsoAccepts?: BoundaryProperties;
};

const asset = (geography: string, release: string) =>
	`/data/boundaries/${geography}/${release}/boundaries.topojson`;

/**
 * The properties sidecar served beside a release's geometry, written by
 * the boundary-properties build stage. Derived from the asset URL rather than
 * declared per release, so the two cannot name different releases; the
 * substitution is on the filename, which leaves any version query in place.
 */
export const propertiesAsset = (asset: string) =>
	asset.replace(/\/boundaries\.(?:topojson|pmtiles)/, "/properties.json");

/**
 * Authoritative catalogue of the boundary releases the atlas supports.
 *
 * Add a release here and it is served, compiled and offered as a match target;
 * nothing else needs editing. Everything the rest of the app reads, property
 * keys, per-year assets, the geography a code key belongs to, is derived from
 * this list below, so the list cannot disagree with itself.
 */
const CATALOG = {
	ward: {
		releases: [
			{
				id: "2026-05-uk-bgc",
				year: 2026,
				month: 5,
				extent: "uk",
				codeKey: "WD26CD",
				nameKey: "WD26NM",
				parentCodeKey: "LAD26CD",
				asset: asset("ward", "2026-05-uk-bgc"),
			},
			{
				id: "2025-12-uk-bgc",
				year: 2025,
				month: 12,
				extent: "uk",
				codeKey: "WD25CD",
				nameKey: "WD25NM",
				parentCodeKey: "LAD25CD",
				asset: asset("ward", "2025-12-uk-bgc"),
			},
			{
				id: "2025-05-uk-bgc-v2",
				year: 2025,
				month: 5,
				extent: "uk",
				codeKey: "WD25CD",
				nameKey: "WD25NM",
				parentCodeKey: "LAD25CD",
				asset: asset("ward", "2025-05-uk-bgc-v2"),
			},
			{
				id: "2024-12-uk-bgc",
				year: 2024,
				month: 12,
				extent: "uk",
				codeKey: "WD24CD",
				nameKey: "WD24NM",
				parentCodeKey: "LAD24CD",
				asset: asset("ward", "2024-12-uk-bgc"),
			},
			{
				id: "2024-05-uk-bgc",
				year: 2024,
				month: 5,
				extent: "uk",
				codeKey: "WD24CD",
				nameKey: "WD24NM",
				asset: asset("ward", "2024-05-uk-bgc"),
			},
			{
				id: "2023-12-uk-bgc",
				year: 2023,
				month: 12,
				extent: "uk",
				codeKey: "WD23CD",
				nameKey: "WD23NM",
				asset: asset("ward", "2023-12-uk-bgc"),
			},
			{
				id: "2023-05-uk-bgc",
				year: 2023,
				month: 5,
				extent: "uk",
				codeKey: "WD23CD",
				nameKey: "WD23NM",
				parentCodeKey: "LAD23CD",
				asset: asset("ward", "2023-05-uk-bgc"),
			},
			{
				id: "2022-12-uk-bgc",
				year: 2022,
				month: 12,
				extent: "uk",
				codeKey: "WD22CD",
				nameKey: "WD22NM",
				parentCodeKey: "LAD22CD",
				asset: asset("ward", "2022-12-uk-bgc"),
			},
			{
				id: "2021-12-uk-bgc",
				year: 2021,
				month: 12,
				extent: "uk",
				codeKey: "WD21CD",
				nameKey: "WD21NM",
				asset: asset("ward", "2021-12-uk-bgc"),
			},
			{
				id: "2020-12-uk-bgc",
				year: 2020,
				month: 12,
				extent: "uk",
				codeKey: "WD20CD",
				nameKey: "WD20NM",
				asset: asset("ward", "2020-12-uk-bgc"),
			},
			{
				id: "2019-12-uk-bgc",
				year: 2019,
				month: 12,
				extent: "uk",
				codeKey: "WD19CD",
				nameKey: "WD19NM",
				asset: asset("ward", "2019-12-uk-bgc"),
			},
			{
				id: "2019-12-gb-bgc",
				year: 2019,
				month: 12,
				extent: "gb",
				codeKey: "wd19cd",
				nameKey: "wd19nm",
				asset: asset("ward", "2019-12-gb-bgc"),
			},
			{
				id: "2018-12-uk-bgc",
				year: 2018,
				month: 12,
				extent: "uk",
				codeKey: "wd18cd",
				nameKey: "wd18nm",
				asset: asset("ward", "2018-12-uk-bgc"),
			},
			{
				id: "2017-12-gb-bgc",
				year: 2017,
				month: 12,
				extent: "gb",
				codeKey: "wd17cd",
				nameKey: "wd17nm",
				asset: asset("ward", "2017-12-gb-bgc"),
			},
			{
				id: "2016-12-gb-bgc",
				year: 2016,
				month: 12,
				extent: "gb",
				codeKey: "wd16cd",
				nameKey: "wd16nm",
				parentCodeKey: "lad16cd",
				asset: asset("ward", "2016-12-gb-bgc"),
			},
			{
				id: "2015-12-gb-bgc",
				year: 2015,
				month: 12,
				extent: "gb",
				codeKey: "wd15cd",
				nameKey: "wd15nm",
				parentCodeKey: "lad15cd",
				asset: asset("ward", "2015-12-gb-bgc"),
			},
			{
				id: "2011-12-ew-bgc",
				year: 2011,
				month: 12,
				extent: "ew",
				codeKey: "wd11cd",
				nameKey: "wd11nm",
				asset: asset("ward", "2011-12-ew-bgc"),
			},
		],
		// May and December 2025 publish the same 8,405 wards; the May release
		// is the corrected V2 and stays the one served for the year.
		aliases: {
			2025: "2025-05-uk-bgc-v2",
			// December names each ward's local authority; May does not.
			2024: "2024-12-uk-bgc",
			2023: "2023-12-uk-bgc",
			2019: "2019-12-uk-bgc",
		},
	},
	constituency: {
		releases: [
			{
				id: "2024-07-uk-bgc",
				year: 2024,
				month: 7,
				extent: "uk",
				codeKey: "PCON24CD",
				nameKey: "PCON24NM",
				asset: asset("constituency", "2024-07-uk-bgc"),
			},
			{
				id: "2022-12-uk-bgc",
				year: 2022,
				month: 12,
				extent: "uk",
				codeKey: "PCON22CD",
				nameKey: "PCON22NM",
				asset: asset("constituency", "2022-12-uk-bgc"),
			},
			{
				id: "2021-12-uk-bgc",
				year: 2021,
				month: 12,
				extent: "uk",
				codeKey: "PCON21CD",
				nameKey: "PCON21NM",
				asset: asset("constituency", "2021-12-uk-bgc"),
			},
			{
				id: "2020-12-uk-bgc",
				year: 2020,
				month: 12,
				extent: "uk",
				codeKey: "PCON20CD",
				nameKey: "PCON20NM",
				asset: asset("constituency", "2020-12-uk-bgc"),
			},
			{
				id: "2019-12-uk-bgc",
				year: 2019,
				month: 12,
				extent: "uk",
				codeKey: "pcon19cd",
				nameKey: "pcon19nm",
				asset: asset("constituency", "2019-12-uk-bgc"),
			},
			{
				id: "2018-12-uk-bgc",
				year: 2018,
				month: 12,
				extent: "uk",
				codeKey: "pcon18cd",
				nameKey: "pcon18nm",
				asset: asset("constituency", "2018-12-uk-bgc"),
			},
			{
				id: "2017-12-uk-bgc",
				year: 2017,
				month: 12,
				extent: "uk",
				codeKey: "PCON17CD",
				nameKey: "PCON17NM",
				asset: asset("constituency", "2017-12-uk-bgc"),
			},
			{
				id: "2016-12-uk-bgc",
				year: 2016,
				month: 12,
				extent: "uk",
				codeKey: "pcon16cd",
				nameKey: "pcon16nm",
				asset: asset("constituency", "2016-12-uk-bgc"),
			},
			{
				id: "2015-12-gb-bgc",
				year: 2015,
				month: 12,
				extent: "gb",
				codeKey: "pcon15cd",
				nameKey: "pcon15nm",
				asset: asset("constituency", "2015-12-gb-bgc"),
			},
		],
		// The 2010–2019 boundary set did not change, so the 2017 geometry also
		// supplies the code-compatible 2010 and 2015 election maps. 2015 is
		// aliased rather than served from its own release because the Dec 2015
		// file covers Great Britain only, and is short six of its own
		// constituencies besides, 626 of the 650 areas, so serving it would
		// drop Northern Ireland, five Scottish seats and one Welsh seat from a
		// year whose areas are identical to 2017's.
		aliases: { 2010: "2017-12-uk-bgc", 2015: "2017-12-uk-bgc" },
	},
	localAuthority: {
		releases: [
			{
				id: "2026-05-uk-bgc",
				year: 2026,
				month: 5,
				extent: "uk",
				codeKey: "LAD26CD",
				nameKey: "LAD26NM",
				asset: asset("local-authority", "2026-05-uk-bgc"),
			},
			{
				id: "2025-12-uk-bgc",
				year: 2025,
				month: 12,
				extent: "uk",
				codeKey: "LAD25CD",
				nameKey: "LAD25NM",
				asset: asset("local-authority", "2025-12-uk-bgc"),
			},
			{
				id: "2025-05-uk-bgc-v2",
				year: 2025,
				month: 5,
				extent: "uk",
				codeKey: "LAD25CD",
				nameKey: "LAD25NM",
				asset: asset("local-authority", "2025-05-uk-bgc-v2"),
			},
			{
				id: "2024-12-uk-bgc",
				year: 2024,
				month: 12,
				extent: "uk",
				codeKey: "LAD24CD",
				nameKey: "LAD24NM",
				asset: asset("local-authority", "2024-12-uk-bgc"),
			},
			{
				id: "2024-05-uk-bgc",
				year: 2024,
				month: 5,
				extent: "uk",
				codeKey: "LAD24CD",
				nameKey: "LAD24NM",
				asset: asset("local-authority", "2024-05-uk-bgc"),
			},
			{
				id: "2023-12-uk-bgc",
				year: 2023,
				month: 12,
				extent: "uk",
				codeKey: "LAD23CD",
				nameKey: "LAD23NM",
				asset: asset("local-authority", "2023-12-uk-bgc"),
			},
			{
				id: "2023-05-uk-bgc-v2",
				year: 2023,
				month: 5,
				extent: "uk",
				codeKey: "LAD23CD",
				nameKey: "LAD23NM",
				asset: asset("local-authority", "2023-05-uk-bgc-v2"),
			},
			{
				id: "2022-12-uk-bgc-v2",
				year: 2022,
				month: 12,
				extent: "uk",
				codeKey: "LAD22CD",
				nameKey: "LAD22NM",
				asset: asset("local-authority", "2022-12-uk-bgc-v2"),
			},
			{
				id: "2021-12-uk-bgc",
				year: 2021,
				month: 12,
				extent: "uk",
				codeKey: "LAD21CD",
				nameKey: "LAD21NM",
				asset: asset("local-authority", "2021-12-uk-bgc"),
			},
			{
				id: "2020-12-uk-bgc",
				year: 2020,
				month: 12,
				extent: "uk",
				codeKey: "LAD20CD",
				nameKey: "LAD20NM",
				asset: asset("local-authority", "2020-12-uk-bgc"),
			},
			{
				id: "2019-12-uk-bgc",
				year: 2019,
				month: 12,
				extent: "uk",
				codeKey: "lad19cd",
				nameKey: "lad19nm",
				asset: asset("local-authority", "2019-12-uk-bgc"),
			},
			{
				id: "2019-04-uk-bgc",
				year: 2019,
				month: 4,
				extent: "uk",
				codeKey: "LAD19CD",
				nameKey: "LAD19NM",
				asset: asset("local-authority", "2019-04-uk-bgc"),
			},
			{
				id: "2018-12-uk-bgc",
				year: 2018,
				month: 12,
				extent: "uk",
				codeKey: "lad18cd",
				nameKey: "lad18nm",
				asset: asset("local-authority", "2018-12-uk-bgc"),
			},
			{
				id: "2017-12-gb-bgc",
				year: 2017,
				month: 12,
				extent: "gb",
				codeKey: "LAD17CD",
				nameKey: "LAD17NM",
				asset: asset("local-authority", "2017-12-gb-bgc"),
			},
			{
				id: "2016-12-gb-bgc",
				year: 2016,
				month: 12,
				extent: "gb",
				codeKey: "LAD16CD",
				nameKey: "LAD16NM",
				asset: asset("local-authority", "2016-12-gb-bgc"),
			},
			{
				id: "2015-12-gb-bgc",
				year: 2015,
				month: 12,
				extent: "gb",
				codeKey: "lad15cd",
				nameKey: "lad15nm",
				asset: asset("local-authority", "2015-12-gb-bgc"),
			},
			{
				id: "2011-12-gb-bgc",
				year: 2011,
				month: 12,
				extent: "gb",
				codeKey: "lad11cd",
				nameKey: "lad11nm",
				asset: asset("local-authority", "2011-12-gb-bgc"),
			},
			{
				id: "2009-12-gb-bgc",
				year: 2009,
				month: 12,
				extent: "gb",
				codeKey: "lad09cd",
				nameKey: "lad09nm",
				asset: asset("local-authority", "2009-12-gb-bgc"),
			},
			{
				id: "2008-12-gb-bgc",
				year: 2008,
				month: 12,
				extent: "gb",
				codeKey: "LAD08CD",
				nameKey: "LAD08NM",
				asset: asset("local-authority", "2008-12-gb-bgc"),
			},
		],
		// May and December publish the same 361 authorities in 2024 and 2025.
		// The May releases stay the ones served, so datasets and the
		// precompiled constituency overlaps keep joining the geometry they
		// were built against.
		aliases: {
			2025: "2025-05-uk-bgc-v2",
			2024: "2024-05-uk-bgc",
			2023: "2023-12-uk-bgc",
			2019: "2019-12-uk-bgc",
		},
	},
	lsoa: {
		releases: [
			{
				id: "2021-12-ew-bgc-v5",
				year: 2021,
				month: 12,
				extent: "ew",
				codeKey: "LSOA21CD",
				nameKey: "LSOA21NM",
				asset: asset("lsoa", "2021-12-ew-bgc-v5"),
			},
			{
				id: "2011-12-ew-bgc-v3",
				year: 2011,
				month: 12,
				extent: "ew",
				codeKey: "LSOA11CD",
				nameKey: "LSOA11NM",
				asset: asset("lsoa", "2011-12-ew-bgc-v3"),
			},
			{
				id: "2011-12-w-bgc",
				year: 2011,
				month: 12,
				extent: "w",
				codeKey: "LSOA11CD",
				nameKey: "LSOA11NM",
				asset: asset("lsoa", "2011-12-w-bgc"),
			},
			{
				id: "2001-12-ew-bgc-v2",
				year: 2001,
				month: 12,
				extent: "ew",
				codeKey: "LSOA01CD",
				nameKey: "LSOA01NM",
				holdReason:
					"The revised source is available in the API but has not been compiled into website map tiles.",
			},
			{
				id: "2001-12-ew-bgc",
				year: 2001,
				month: 12,
				extent: "ew",
				codeKey: "LSOA01CD",
				nameKey: "LSOA01NM",
				asset: asset("lsoa", "2001-12-ew-bgc"),
			},
		],
		// Both releases are 2011; the England-and-Wales one covers the other.
		aliases: { 2021: "2021-12-ew-bgc-v5", 2011: "2011-12-ew-bgc-v3" },
		alsoAccepts: { code: ["LSOA21CD"], name: ["LSOA21NM"] },
	},
	dataZone: {
		releases: [
			{
				// Held, not served: the 2022 data zones that replace 2011's.
				// Published only as a British National Grid shapefile, which the
				// map compiler cannot read. Only the NRS small-area population
				// is keyed by 2022 codes; it reaches the map through conversion.
				id: "2022-sc-bfc",
				year: 2022,
				extent: "sc",
				codeKey: "dzcode",
				nameKey: "dzname",
				holdReason:
					"It is published only as a British National Grid shapefile. The NRS small-area population is keyed by it and reaches the map converted onto wards, constituencies and councils.",
			},
			{
				// Held, not served: NISRA's Census 2021 data zones for Northern
				// Ireland. The API compiles their codes and names; the NISRA
				// small-area population is keyed by them and converted onward.
				id: "2021-ni",
				year: 2021,
				extent: "ni",
				codeKey: "DZ2021_cd",
				nameKey: "DZ2021_nm",
				holdReason:
					"Only the NISRA small-area population is keyed by Northern Ireland data zones, and it reaches the map converted onto councils.",
			},
			{
				id: "2011-12-sc-bfc",
				year: 2011,
				month: 12,
				extent: "sc",
				codeKey: "DataZone",
				nameKey: "Name",
				asset: asset("data-zone", "2011-12-sc-bfc"),
			},
			{
				// Held, not served: the 2001 data zones that 2011's replaced.
				// The API compiles their codes and the few names published;
				// no dataset is keyed by them.
				id: "2001-sc-bfc",
				year: 2001,
				extent: "sc",
				codeKey: "DZ_CODE",
				nameKey: "DZ_NAME",
				holdReason:
					"It is published only as a British National Grid shapefile, and no dataset is keyed by 2001 data zones.",
			},
		],
	},
	superOutputArea: {
		releases: [
			{
				id: "2011-ni",
				year: 2011,
				extent: "ni",
				codeKey: "SOA_CODE",
				nameKey: "SOA_LABEL",
				asset: asset("super-output-area", "2011-ni"),
			},
		],
		alsoAccepts: {
			code: ["SOA2011", "SOA"],
			name: ["SOA2011 Name", "SOA Name"],
		},
	},
	country: {
		releases: [
			{
				id: "2025-12-uk-bgc",
				year: 2025,
				month: 12,
				extent: "uk",
				codeKey: "CTRY25CD",
				nameKey: "CTRY25NM",
				asset: asset("country", "2025-12-uk-bgc"),
			},
			{
				id: "2024-12-uk-bgc",
				year: 2024,
				month: 12,
				extent: "uk",
				codeKey: "CTRY24CD",
				nameKey: "CTRY24NM",
				asset: asset("country", "2024-12-uk-bgc"),
			},
			{
				id: "2023-12-uk-bgc",
				year: 2023,
				month: 12,
				extent: "uk",
				codeKey: "CTRY23CD",
				nameKey: "CTRY23NM",
				asset: asset("country", "2023-12-uk-bgc"),
			},
			{
				id: "2022-12-uk-bgc",
				year: 2022,
				month: 12,
				extent: "uk",
				codeKey: "CTRY22CD",
				nameKey: "CTRY22NM",
				asset: asset("country", "2022-12-uk-bgc"),
			},
			{
				id: "2021-12-uk-bgc",
				year: 2021,
				month: 12,
				extent: "uk",
				codeKey: "CTRY21CD",
				nameKey: "CTRY21NM",
				asset: asset("country", "2021-12-uk-bgc"),
			},
			{
				id: "2020-12-uk-bgc",
				year: 2020,
				month: 12,
				extent: "uk",
				codeKey: "CTRY20CD",
				nameKey: "CTRY20NM",
				asset: asset("country", "2020-12-uk-bgc"),
			},
		],
	},
	localPlanningAuthority: {
		releases: [
			{
				id: "2026-01-uk-bgc-v2",
				year: 2026,
				month: 1,
				extent: "uk",
				codeKey: "LPA26CD",
				nameKey: "LPA26NM",
				asset: asset("local-planning-authority", "2026-01-uk-bgc-v2"),
			},
			{
				id: "2023-04-uk-bgc-v2",
				year: 2023,
				month: 4,
				extent: "uk",
				codeKey: "LPA23CD",
				nameKey: "LPA23NM",
				asset: asset("local-planning-authority", "2023-04-uk-bgc-v2"),
			},
			{
				id: "2022-04-uk-bgc",
				year: 2022,
				month: 4,
				extent: "uk",
				codeKey: "LPA22CD",
				nameKey: "LPA22NM",
				asset: asset("local-planning-authority", "2022-04-uk-bgc"),
			},
			{
				id: "2021-05-uk-bgc",
				year: 2021,
				month: 5,
				extent: "uk",
				codeKey: "LPA21CD",
				nameKey: "LPA21NM",
				asset: asset("local-planning-authority", "2021-05-uk-bgc"),
			},
			{
				id: "2020-04-uk-bgc",
				year: 2020,
				month: 4,
				extent: "uk",
				codeKey: "LPA19CD",
				nameKey: "LPA19NM",
				asset: asset("local-planning-authority", "2020-04-uk-bgc"),
			},
			{
				id: "2019-04-uk-bgc",
				year: 2019,
				month: 4,
				extent: "uk",
				codeKey: "lpa19cd",
				nameKey: "lpa19nm",
				asset: asset("local-planning-authority", "2019-04-uk-bgc"),
			},
		],
	},
	region: {
		releases: [
			{
				id: "2025-12-en-bgc",
				year: 2025,
				month: 12,
				extent: "en",
				codeKey: "RGN25CD",
				nameKey: "RGN25NM",
				asset: asset("region", "2025-12-en-bgc"),
			},
			{
				id: "2024-12-en-bgc",
				year: 2024,
				month: 12,
				extent: "en",
				codeKey: "RGN24CD",
				nameKey: "RGN24NM",
				asset: asset("region", "2024-12-en-bgc"),
			},
			{
				id: "2023-12-en-bgc",
				year: 2023,
				month: 12,
				extent: "en",
				codeKey: "RGN23CD",
				nameKey: "RGN23NM",
				asset: asset("region", "2023-12-en-bgc"),
			},
			{
				id: "2022-12-en-bgc",
				year: 2022,
				month: 12,
				extent: "en",
				codeKey: "RGN22CD",
				nameKey: "RGN22NM",
				asset: asset("region", "2022-12-en-bgc"),
			},
			{
				id: "2021-12-en-bgc",
				year: 2021,
				month: 12,
				extent: "en",
				codeKey: "RGN21CD",
				nameKey: "RGN21NM",
				asset: asset("region", "2021-12-en-bgc"),
			},
			{
				id: "2020-12-en-bgc",
				year: 2020,
				month: 12,
				extent: "en",
				codeKey: "RGN20CD",
				nameKey: "RGN20NM",
				asset: asset("region", "2020-12-en-bgc"),
			},
		],
	},
	countyAndUnitaryAuthority: {
		releases: [
			{
				id: "2025-12-uk-bgc",
				year: 2025,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA25CD",
				nameKey: "CTYUA25NM",
				asset: asset("county-and-unitary-authority", "2025-12-uk-bgc"),
			},
			{
				id: "2024-12-uk-bgc",
				year: 2024,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA24CD",
				nameKey: "CTYUA24NM",
				asset: asset("county-and-unitary-authority", "2024-12-uk-bgc"),
			},
			{
				id: "2023-12-uk-bgc",
				year: 2023,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA23CD",
				nameKey: "CTYUA23NM",
				asset: asset("county-and-unitary-authority", "2023-12-uk-bgc"),
			},
			{
				id: "2023-05-uk-bgc",
				year: 2023,
				month: 5,
				extent: "uk",
				codeKey: "CTYUA23CD",
				nameKey: "CTYUA23NM",
				asset: asset("county-and-unitary-authority", "2023-05-uk-bgc"),
			},
			{
				id: "2022-12-uk-bgc",
				year: 2022,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA22CD",
				nameKey: "CTYUA22NM",
				asset: asset("county-and-unitary-authority", "2022-12-uk-bgc"),
			},
			{
				id: "2021-12-uk-bgc",
				year: 2021,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA21CD",
				nameKey: "CTYUA21NM",
				asset: asset("county-and-unitary-authority", "2021-12-uk-bgc"),
			},
			{
				id: "2021-05-uk-bgc",
				year: 2021,
				month: 5,
				extent: "uk",
				codeKey: "CTYUA21CD",
				nameKey: "CTYUA21NM",
				asset: asset("county-and-unitary-authority", "2021-05-uk-bgc"),
			},
			{
				id: "2020-12-uk-bgc",
				year: 2020,
				month: 12,
				extent: "uk",
				codeKey: "CTYUA20CD",
				nameKey: "CTYUA20NM",
				asset: asset("county-and-unitary-authority", "2020-12-uk-bgc"),
			},
			{
				id: "2019-12-uk-gcb",
				year: 2019,
				month: 12,
				extent: "uk",
				codeKey: "ctyua19cd",
				nameKey: "ctyua19nm",
				asset: asset("county-and-unitary-authority", "2019-12-uk-gcb"),
			},
			{
				id: "2019-04-uk-bgc",
				year: 2019,
				month: 4,
				extent: "uk",
				codeKey: "ctyua19cd",
				nameKey: "ctyua19nm",
				asset: asset("county-and-unitary-authority", "2019-04-uk-bgc"),
			},
		],
	},
	integratedCareBoard: {
		releases: [
			{
				id: "2026-04-en-bgc",
				year: 2026,
				month: 4,
				extent: "en",
				codeKey: "ICB26CD",
				nameKey: "ICB26NM",
				asset: asset("integrated-care-board", "2026-04-en-bgc"),
			},
			{
				id: "2023-04-en-bgc",
				year: 2023,
				month: 4,
				extent: "en",
				codeKey: "ICB23CD",
				nameKey: "ICB23NM",
				holdReason:
					"Held for the NHS waiting times to March 2026, which are on these boards; the map draws the April 2026 boards.",
			},
			{
				id: "2022-07-en-bgc-v3",
				year: 2022,
				month: 7,
				extent: "en",
				codeKey: "ICB22CD",
				nameKey: "ICB22NM",
				asset: asset("integrated-care-board", "2022-07-en-bgc-v3"),
			},
		],
	},
	msoa: {
		releases: [
			{
				id: "2021-12-ew-bgc-v3",
				year: 2021,
				month: 12,
				extent: "ew",
				codeKey: "MSOA21CD",
				nameKey: "MSOA21NM",
				asset: asset("msoa", "2021-12-ew-bgc-v3"),
			},
			{
				id: "2011-12-ew-bgc-v3",
				year: 2011,
				month: 12,
				extent: "ew",
				codeKey: "MSOA11CD",
				nameKey: "MSOA11NM",
				holdReason:
					"The historical source is available in the API but has not been compiled into website map tiles.",
			},
			{
				id: "2001-12-ew-bgc-v2",
				year: 2001,
				month: 12,
				extent: "ew",
				codeKey: "MSOA01CD",
				nameKey: "MSOA01NM",
				holdReason:
					"The historical source is available in the API but has not been compiled into website map tiles.",
			},
		],
	},
	communitySafetyPartnership: {
		releases: [
			{
				id: "2023-12-ew-bgc",
				year: 2023,
				month: 12,
				extent: "ew",
				codeKey: "CSP23CD",
				nameKey: "CSP23NM",
				asset: asset("community-safety-partnership", "2023-12-ew-bgc"),
			},
			{
				id: "2022-12-ew-bgc",
				year: 2022,
				month: 12,
				extent: "ew",
				codeKey: "CSP22CD",
				nameKey: "CSP22NM",
				asset: asset("community-safety-partnership", "2022-12-ew-bgc"),
			},
			{
				id: "2021-12-ew-bgc",
				year: 2021,
				month: 12,
				extent: "ew",
				codeKey: "CSP21CD",
				nameKey: "CSP21NM",
				asset: asset("community-safety-partnership", "2021-12-ew-bgc"),
			},
			{
				id: "2020-12-ew-bgc",
				year: 2020,
				month: 12,
				extent: "ew",
				codeKey: "CSP20CD",
				nameKey: "CSP20NM",
				asset: asset("community-safety-partnership", "2020-12-ew-bgc"),
			},
			{
				id: "2019-12-ew-bgc",
				year: 2019,
				month: 12,
				extent: "ew",
				codeKey: "CSP19CD",
				nameKey: "CSP19NM",
				asset: asset("community-safety-partnership", "2019-12-ew-bgc"),
			},
			{
				id: "2017-12-ew-bgc",
				year: 2017,
				month: 12,
				extent: "ew",
				codeKey: "csp17cd",
				nameKey: "csp17nm",
				asset: asset("community-safety-partnership", "2017-12-ew-bgc"),
			},
		],
	},
	policeForceArea: {
		releases: [
			{
				id: "2024-12-ew-bgc",
				year: 2024,
				month: 12,
				extent: "ew",
				codeKey: "PFA24CD",
				nameKey: "PFA24NM",
				asset: asset("police-force-area", "2024-12-ew-bgc"),
			},
			{
				id: "2023-12-ew-bgc",
				year: 2023,
				month: 12,
				extent: "ew",
				codeKey: "PFA23CD",
				nameKey: "PFA23NM",
				asset: asset("police-force-area", "2023-12-ew-bgc"),
			},
			{
				id: "2022-12-ew-bgc",
				year: 2022,
				month: 12,
				extent: "ew",
				codeKey: "PFA22CD",
				nameKey: "PFA22NM",
				asset: asset("police-force-area", "2022-12-ew-bgc"),
			},
			{
				id: "2021-12-ew-bgc",
				year: 2021,
				month: 12,
				extent: "ew",
				codeKey: "PFA21CD",
				nameKey: "PFA21NM",
				asset: asset("police-force-area", "2021-12-ew-bgc"),
			},
			{
				id: "2020-12-ew-bgc",
				year: 2020,
				month: 12,
				extent: "ew",
				codeKey: "PFA20CD",
				nameKey: "PFA20NM",
				asset: asset("police-force-area", "2020-12-ew-bgc"),
			},
			{
				id: "2019-12-ew-bgc",
				year: 2019,
				month: 12,
				extent: "ew",
				codeKey: "PFA19CD",
				nameKey: "PFA19NM",
				asset: asset("police-force-area", "2019-12-ew-bgc"),
			},
			{
				id: "2017-12-ew-bgc",
				year: 2017,
				month: 12,
				extent: "ew",
				codeKey: "pfa17cd",
				nameKey: "pfa17nm",
				asset: asset("police-force-area", "2017-12-ew-bgc"),
			},
		],
	},
	combinedAuthority: {
		releases: [
			{
				id: "2025-12-en-bgc",
				year: 2025,
				month: 12,
				extent: "en",
				codeKey: "CAUTH25CD",
				nameKey: "CAUTH25NM",
				asset: asset("combined-authority", "2025-12-en-bgc"),
			},
			{
				id: "2025-05-en-bgc",
				year: 2025,
				month: 5,
				extent: "en",
				codeKey: "CAUTH25CD",
				nameKey: "CAUTH25NM",
				asset: asset("combined-authority", "2025-05-en-bgc"),
			},
			{
				id: "2023-12-en-bgc",
				year: 2023,
				month: 12,
				extent: "en",
				codeKey: "CAUTH23CD",
				nameKey: "CAUTH23NM",
				asset: asset("combined-authority", "2023-12-en-bgc"),
			},
			{
				id: "2022-12-en-bgc",
				year: 2022,
				month: 12,
				extent: "en",
				codeKey: "CAUTH22CD",
				nameKey: "CAUTH22NM",
				asset: asset("combined-authority", "2022-12-en-bgc"),
			},
			{
				id: "2021-12-en-bgc",
				year: 2021,
				month: 12,
				extent: "en",
				codeKey: "CAUTH21CD",
				nameKey: "CAUTH21NM",
				asset: asset("combined-authority", "2021-12-en-bgc"),
			},
		],
	},
	ceremonialCounty: {
		releases: [
			{
				id: "2025-12-ew-bgc",
				year: 2025,
				month: 12,
				extent: "ew",
				codeKey: "CCTY25CD",
				nameKey: "CCTY25NM",
				asset: asset("ceremonial-county", "2025-12-ew-bgc"),
			},
		],
	},
	itl1: {
		releases: [
			{
				id: "2025-01-uk-bgc",
				year: 2025,
				month: 1,
				extent: "uk",
				codeKey: "ITL125CD",
				nameKey: "ITL125NM",
				asset: asset("itl1", "2025-01-uk-bgc"),
			},
			{
				id: "2021-01-uk-bgc",
				year: 2021,
				month: 1,
				extent: "uk",
				codeKey: "ITL121CD",
				nameKey: "ITL121NM",
				asset: asset("itl1", "2021-01-uk-bgc"),
			},
			{
				id: "2018-01-uk-bgc",
				year: 2018,
				month: 1,
				extent: "uk",
				codeKey: "nuts118cd",
				nameKey: "nuts118nm",
				asset: asset("itl1", "2018-01-uk-bgc"),
			},
		],
	},
	itl2: {
		releases: [
			{
				id: "2025-01-uk-bgc",
				year: 2025,
				month: 1,
				extent: "uk",
				codeKey: "ITL225CD",
				nameKey: "ITL225NM",
				asset: asset("itl2", "2025-01-uk-bgc"),
			},
			{
				id: "2021-01-uk-bgc-v2",
				year: 2021,
				month: 1,
				extent: "uk",
				codeKey: "ITL221CD",
				nameKey: "ITL221NM",
				asset: asset("itl2", "2021-01-uk-bgc-v2"),
			},
			{
				id: "2018-01-uk-bgc",
				year: 2018,
				month: 1,
				extent: "uk",
				codeKey: "nuts218cd",
				nameKey: "nuts218nm",
				asset: asset("itl2", "2018-01-uk-bgc"),
			},
		],
	},
	itl3: {
		releases: [
			{
				id: "2025-01-uk-bgc-v2",
				year: 2025,
				month: 1,
				extent: "uk",
				codeKey: "ITL325CD",
				nameKey: "ITL325NM",
				asset: asset("itl3", "2025-01-uk-bgc-v2"),
			},
			{
				id: "2021-01-uk-bgc-v3",
				year: 2021,
				month: 1,
				extent: "uk",
				codeKey: "ITL321CD",
				nameKey: "ITL321NM",
				asset: asset("itl3", "2021-01-uk-bgc-v3"),
			},
			{
				id: "2018-01-uk-bgc",
				year: 2018,
				month: 1,
				extent: "uk",
				codeKey: "nuts318cd",
				nameKey: "nuts318nm",
				asset: asset("itl3", "2018-01-uk-bgc"),
			},
		],
	},
	majorTownAndCity: {
		releases: [
			{
				id: "2015-12-ew-bgc",
				year: 2015,
				month: 12,
				extent: "ew",
				codeKey: "TCITY15CD",
				nameKey: "TCITY15NM",
				asset: asset("major-town-and-city", "2015-12-ew-bgc"),
			},
		],
	},
	builtUpArea: {
		releases: [
			{
				id: "2024-12-ew-bgg-v2",
				year: 2024,
				month: 12,
				extent: "ew",
				codeKey: "BUA24CD",
				nameKey: "BUA24NM",
				asset: asset("built-up-area", "2024-12-ew-bgg-v2"),
			},
			{
				id: "2022-12-gb-bgg",
				year: 2022,
				month: 12,
				extent: "gb",
				codeKey: "BUA22CD",
				nameKey: "BUA22NM",
				asset: asset("built-up-area", "2022-12-gb-bgg"),
			},
			{
				id: "2011-12-ew-bgg-v2",
				year: 2011,
				month: 12,
				extent: "ew",
				codeKey: "BUA11CD",
				nameKey: "BUA11NM",
				asset: asset("built-up-area", "2011-12-ew-bgg-v2"),
			},
		],
	},
	scottishParliamentaryConstituency: {
		releases: [
			{
				id: "2026-05-sc-bgc",
				year: 2026,
				month: 5,
				extent: "sc",
				codeKey: "SPC26CD",
				nameKey: "SPC26NM",
				asset: asset(
					"scottish-parliamentary-constituency",
					"2026-05-sc-bgc",
				),
			},
			{
				id: "2022-12-sc-bgc",
				year: 2022,
				month: 12,
				extent: "sc",
				codeKey: "SPC22CD",
				nameKey: "SPC22NM",
				asset: asset(
					"scottish-parliamentary-constituency",
					"2022-12-sc-bgc",
				),
			},
			{
				id: "2021-05-sc-bgc",
				year: 2021,
				month: 5,
				extent: "sc",
				codeKey: "SPC21CD",
				nameKey: "SPC21NM",
				asset: asset(
					"scottish-parliamentary-constituency",
					"2021-05-sc-bgc",
				),
			},
			{
				id: "2016-05-sc-gcb",
				year: 2016,
				month: 5,
				extent: "sc",
				codeKey: "spc16cd",
				nameKey: "spc16nm",
				asset: asset(
					"scottish-parliamentary-constituency",
					"2016-05-sc-gcb",
				),
			},
		],
	},
	scottishParliamentaryRegion: {
		releases: [
			{
				id: "2026-05-sc-bgc",
				year: 2026,
				month: 5,
				extent: "sc",
				codeKey: "SPR26CD",
				nameKey: "SPR26NM",
				asset: asset("scottish-parliamentary-region", "2026-05-sc-bgc"),
			},
			{
				id: "2022-12-sc-bgc",
				year: 2022,
				month: 12,
				extent: "sc",
				codeKey: "SPR22CD",
				nameKey: "SPR22NM",
				asset: asset("scottish-parliamentary-region", "2022-12-sc-bgc"),
			},
		],
	},
	seneddConstituency: {
		releases: [
			{
				id: "2026-05-w-bgc",
				year: 2026,
				month: 5,
				extent: "w",
				codeKey: "SENC26CD",
				nameKey: "SENC26NM",
				holdReason:
					"The new constituency source is available in the API but has not been compiled into website map tiles.",
			},
			{
				id: "2022-12-w-bgc",
				year: 2022,
				month: 12,
				extent: "w",
				codeKey: "SENC22CD",
				nameKey: "SENC22NM",
				asset: asset("senedd-constituency", "2022-12-w-bgc"),
			},
		],
	},
	seneddElectoralRegion: {
		releases: [
			{
				id: "2022-12-w-bgc",
				year: 2022,
				month: 12,
				extent: "w",
				codeKey: "SENER22CD",
				nameKey: "SENER22NM",
				asset: asset("senedd-electoral-region", "2022-12-w-bgc"),
			},
		],
	},
	localHealthBoard: {
		releases: [
			{
				id: "2023-12-w-bgc",
				year: 2023,
				month: 12,
				extent: "w",
				codeKey: "LHB23CD",
				nameKey: "LHB23NM",
				asset: asset("local-health-board", "2023-12-w-bgc"),
			},
			{
				id: "2022-04-w-bgc",
				year: 2022,
				month: 4,
				extent: "w",
				codeKey: "LHB22CD",
				nameKey: "LHB22NM",
				asset: asset("local-health-board", "2022-04-w-bgc"),
			},
			{
				id: "2020-04-w-bgc",
				year: 2020,
				month: 4,
				extent: "w",
				codeKey: "LHB20CD",
				nameKey: "LHB20NM",
				asset: asset("local-health-board", "2020-04-w-bgc"),
			},
		],
	},
	nhsEnglandRegion: {
		releases: [
			{
				id: "2024-01-en-bgc",
				year: 2024,
				month: 1,
				extent: "en",
				codeKey: "NHSER24CD",
				nameKey: "NHSER24NM",
				asset: asset("nhs-england-region", "2024-01-en-bgc"),
			},
			{
				id: "2022-07-en-bgc",
				year: 2022,
				month: 7,
				extent: "en",
				codeKey: "NHSER22CD",
				nameKey: "NHSER22NM",
				asset: asset("nhs-england-region", "2022-07-en-bgc"),
			},
			{
				id: "2021-04-en-bgc",
				year: 2021,
				month: 4,
				extent: "en",
				codeKey: "NHSER21CD",
				nameKey: "NHSER21NM",
				asset: asset("nhs-england-region", "2021-04-en-bgc"),
			},
		],
	},
	subIntegratedCareBoardLocation: {
		releases: [
			{
				id: "2026-04-en-bgc",
				year: 2026,
				month: 4,
				extent: "en",
				codeKey: "SICBL26CD",
				nameKey: "SICBL26NM",
				parentCodeKey: "ICB26CD",
				asset: asset(
					"sub-integrated-care-board-location",
					"2026-04-en-bgc",
				),
			},
			{
				id: "2022-07-en-bgc",
				year: 2022,
				month: 7,
				extent: "en",
				codeKey: "SICBL22CD",
				nameKey: "SICBL22NM",
				asset: asset(
					"sub-integrated-care-board-location",
					"2022-07-en-bgc",
				),
			},
		],
	},
	clinicalCommissioningGroup: {
		releases: [
			{
				id: "2021-04-en-bgc",
				year: 2021,
				month: 4,
				extent: "en",
				codeKey: "CCG21CD",
				nameKey: "CCG21NM",
				asset: asset("clinical-commissioning-group", "2021-04-en-bgc"),
			},
			{
				id: "2020-04-en-bgc",
				year: 2020,
				month: 4,
				extent: "en",
				codeKey: "ccg20cd",
				nameKey: "ccg20nm",
				asset: asset("clinical-commissioning-group", "2020-04-en-bgc"),
			},
			{
				id: "2019-04-en-bgc",
				year: 2019,
				month: 4,
				extent: "en",
				codeKey: "CCG19CD",
				nameKey: "CCG19NM",
				asset: asset("clinical-commissioning-group", "2019-04-en-bgc"),
			},
		],
	},
	localEnterprisePartnership: {
		releases: [
			{
				id: "2022-12-en-bgc",
				year: 2022,
				month: 12,
				extent: "en",
				codeKey: "LEP22CD",
				nameKey: "LEP22NM",
				asset: asset("local-enterprise-partnership", "2022-12-en-bgc"),
			},
			{
				id: "2021-05-en-bgc",
				year: 2021,
				month: 5,
				extent: "en",
				codeKey: "LEP21CD",
				nameKey: "LEP21NM",
				asset: asset("local-enterprise-partnership", "2021-05-en-bgc"),
			},
			{
				id: "2020-04-en-bgc",
				year: 2020,
				month: 4,
				extent: "en",
				codeKey: "lep20cd",
				nameKey: "lep20nm",
				asset: asset("local-enterprise-partnership", "2020-04-en-bgc"),
			},
		],
	},
	fireAndRescueAuthority: {
		releases: [
			{
				id: "2024-12-ew-bgc",
				year: 2024,
				month: 12,
				extent: "ew",
				codeKey: "FRA24CD",
				nameKey: "FRA24NM",
				asset: asset("fire-and-rescue-authority", "2024-12-ew-bgc"),
			},
			{
				id: "2023-12-ew-bgc",
				year: 2023,
				month: 12,
				extent: "ew",
				codeKey: "FRA23CD",
				nameKey: "FRA23NM",
				asset: asset("fire-and-rescue-authority", "2023-12-ew-bgc"),
			},
			{
				id: "2022-12-ew-bgc",
				year: 2022,
				month: 12,
				extent: "ew",
				codeKey: "FRA22CD",
				nameKey: "FRA22NM",
				asset: asset("fire-and-rescue-authority", "2022-12-ew-bgc"),
			},
			{
				id: "2021-05-ew-bgc",
				year: 2021,
				month: 5,
				extent: "ew",
				codeKey: "FRA21CD",
				nameKey: "FRA21NM",
				asset: asset("fire-and-rescue-authority", "2021-05-ew-bgc"),
			},
			{
				id: "2019-12-ew-bgc",
				year: 2019,
				month: 12,
				extent: "ew",
				codeKey: "FRA19CD",
				nameKey: "FRA19NM",
				asset: asset("fire-and-rescue-authority", "2019-12-ew-bgc"),
			},
			{
				id: "2017-12-ew-bgc",
				year: 2017,
				month: 12,
				extent: "ew",
				codeKey: "fra17cd",
				nameKey: "fra17nm",
				asset: asset("fire-and-rescue-authority", "2017-12-ew-bgc"),
			},
		],
	},
	nationalPark: {
		releases: [
			{
				id: "2022-12-gb-bgc-v4",
				year: 2022,
				month: 12,
				extent: "gb",
				codeKey: "NPARK22CD",
				nameKey: "NPARK22NM",
				asset: asset("national-park", "2022-12-gb-bgc-v4"),
			},
			{
				id: "2021-12-gb-bgc",
				year: 2021,
				month: 12,
				extent: "gb",
				codeKey: "NPARK21CD",
				nameKey: "NPARK21NM",
				asset: asset("national-park", "2021-12-gb-bgc"),
			},
			{
				id: "2020-12-gb-bgc",
				year: 2020,
				month: 12,
				extent: "gb",
				codeKey: "NPARK20CD",
				nameKey: "NPARK20NM",
				asset: asset("national-park", "2020-12-gb-bgc"),
			},
			{
				id: "2019-12-gb-bgc",
				year: 2019,
				month: 12,
				extent: "gb",
				codeKey: "NPARK19CD",
				nameKey: "NPARK19NM",
				asset: asset("national-park", "2019-12-gb-bgc"),
			},
		],
	},
	countyElectoralDivision: {
		releases: [
			{
				id: "2026-05-en-bgc",
				year: 2026,
				month: 5,
				extent: "en",
				codeKey: "CED26CD",
				nameKey: "CED26NM",
				asset: asset("county-electoral-division", "2026-05-en-bgc"),
			},
			{
				id: "2025-05-en-bgc",
				year: 2025,
				month: 5,
				extent: "en",
				codeKey: "CED25CD",
				nameKey: "CED25NM",
				holdReason:
					"Held for the May 2025 county council results; the map draws the May 2024 and May 2026 divisions either side.",
			},
			{
				id: "2024-05-en-bgc-v3",
				year: 2024,
				month: 5,
				extent: "en",
				codeKey: "CED24CD",
				nameKey: "CED24NM",
				parentCodeKey: "LAD24CD",
				asset: asset("county-electoral-division", "2024-05-en-bgc-v3"),
			},
			{
				id: "2023-05-en-bgc",
				year: 2023,
				month: 5,
				extent: "en",
				codeKey: "CED23CD",
				nameKey: "CED23NM",
				asset: asset("county-electoral-division", "2023-05-en-bgc"),
			},
			{
				id: "2017-05-en-names",
				year: 2017,
				month: 5,
				extent: "en",
				codeKey: "CED17CD",
				nameKey: "CED17NM",
				holdReason:
					"Names and codes only, for the May 2017 county council results; ONS published no boundaries.",
			},
		],
	},
	districtElectoralArea: {
		releases: [
			{
				// OSNI names the areas only; the fetch script keys them by
				// NISRA's DEA2014 codes.
				id: "2012-ni",
				year: 2012,
				extent: "ni",
				codeKey: "DEA14CD",
				nameKey: "DEA14NM",
				asset: asset("district-electoral-area", "2012-ni"),
			},
		],
	},
	londonAssemblyConstituency: {
		releases: [
			{
				id: "2018-12-en-bgc",
				year: 2018,
				month: 12,
				extent: "en",
				codeKey: "lac18cd",
				nameKey: "lac18nm",
				asset: asset("london-assembly-constituency", "2018-12-en-bgc"),
			},
		],
	},
	travelToWorkArea: {
		releases: [
			{
				id: "2011-12-uk-gcb",
				year: 2011,
				month: 12,
				extent: "uk",
				codeKey: "TTWA11CD",
				nameKey: "TTWA11NM",
				asset: asset("travel-to-work-area", "2011-12-uk-gcb"),
			},
		],
	},
	parish: {
		releases: [
			{
				id: "2026-05-ew-bgc",
				year: 2026,
				month: 5,
				extent: "ew",
				codeKey: "PARNCP26CD",
				nameKey: "PARNCP26NM",
				asset: asset("parish", "2026-05-ew-bgc"),
			},
			{
				id: "2025-05-ew-bgc",
				year: 2025,
				month: 5,
				extent: "ew",
				codeKey: "PARNCP25CD",
				nameKey: "PARNCP25NM",
				asset: asset("parish", "2025-05-ew-bgc"),
			},
			{
				id: "2024-12-ew-bgc",
				year: 2024,
				month: 12,
				extent: "ew",
				codeKey: "PARNCP24CD",
				nameKey: "PARNCP24NM",
				asset: asset("parish", "2024-12-ew-bgc"),
			},
			{
				id: "2023-12-ew-bgc",
				year: 2023,
				month: 12,
				extent: "ew",
				codeKey: "PARNCP23CD",
				nameKey: "PARNCP23NM",
				asset: asset("parish", "2023-12-ew-bgc"),
			},
			{
				id: "2022-12-ew-bgc-v3",
				year: 2022,
				month: 12,
				extent: "ew",
				codeKey: "PARNCP22CD",
				nameKey: "PARNCP22NM",
				asset: asset("parish", "2022-12-ew-bgc-v3"),
			},
			{
				id: "2021-12-ew-bgc",
				year: 2021,
				month: 12,
				extent: "ew",
				codeKey: "PARNCP21CD",
				nameKey: "PARNCP21NM",
				asset: asset("parish", "2021-12-ew-bgc"),
			},
			{
				id: "2019-04-ew-bgc",
				year: 2019,
				month: 4,
				extent: "ew",
				codeKey: "parncp19cd",
				nameKey: "parncp19nm",
				asset: asset("parish", "2019-04-ew-bgc"),
			},
		],
	},
} as const satisfies Record<string, BoundaryFamily>;

export type BoundaryType = keyof typeof CATALOG;

/** A year a geography can be asked for: a release's own, or an aliased one. */
export type BoundaryYear<T extends BoundaryType> =
	| (typeof CATALOG)[T]["releases"][number]["year"]
	| ((typeof CATALOG)[T] extends { aliases: infer A }
			? Extract<keyof A, number>
			: never);

/** Every geography in catalogue order, for callers that handle all of them. */
export const BOUNDARY_TYPES = Object.keys(CATALOG) as BoundaryType[];

/**
 * Geographies under `data/source/boundaries/` that the API serves and the map does
 * not, keyed by folder, with the reason. They are not boundary types: every
 * family in the catalogue is one the map can draw.
 */
export const API_ONLY_GEOGRAPHIES: Readonly<
	Record<string, { geography: string; reason: string }>
> = {
	"output-area": {
		geography: "outputArea",
		reason: "Its 188,880 unnamed areas are more than the map can draw; the API answers hierarchy and lookup questions about them.",
	},
	"historical-constituency": {
		geography: "historicalConstituency",
		reason: "No boundaries are published for constituencies before 2010; the API holds their names so historical results have areas to sit on.",
	},
	"intermediate-zone": {
		geography: "intermediateZone",
		reason: "It is published only as a British National Grid shapefile, which the map compiler cannot read; the API reads the shapefile itself.",
	},
	"scottish-health-board": {
		geography: "scottishHealthBoard",
		reason: "It is published only as a British National Grid shapefile, which the map compiler cannot read; the API reads the shapefile itself.",
	},
	"health-and-social-care-partnership": {
		geography: "healthAndSocialCarePartnership",
		reason: "It is published only as a British National Grid shapefile, which the map compiler cannot read; the API reads the shapefile itself.",
	},
};

/**
 * A geography's code keys and name keys, newest release first and paired by
 * construction, the two lists are read out of the same releases, so they
 * cannot drift apart the way two hand-written arrays can.
 */
const familyProperties = (family: BoundaryFamily): BoundaryProperties => {
	const byCodeKey = new Map<PropertyKeys, string>();
	for (const release of family.releases) {
		if (!byCodeKey.has(release.codeKey)) {
			byCodeKey.set(release.codeKey, release.nameKey);
		}
	}
	const extra = family.alsoAccepts;
	extra?.code.forEach((key, index) => {
		if (!byCodeKey.has(key)) byCodeKey.set(key, extra.name[index] ?? key);
	});
	const parentCode = [
		...new Set(family.releases.flatMap((r) => r.parentCodeKey ?? [])),
	];
	return {
		code: [...byCodeKey.keys()],
		name: [...byCodeKey.values()],
		...(parentCode.length > 0 ? { parentCode } : {}),
	};
};

/**
 * The asset to serve for each year, newest release in the year winning, plus
 * the years aliased onto another release. A release with no compiled asset is
 * skipped rather than served as a broken URL.
 */
const familyVintages = (family: BoundaryFamily): Record<number, string> => {
	const vintages: Record<number, string> = {};
	for (const release of [...family.releases].reverse()) {
		if (release.asset) vintages[release.year] = release.asset;
	}
	for (const [year, id] of Object.entries(family.aliases ?? {})) {
		const target = family.releases.find((r) => r.id === id);
		if (target?.asset) vintages[Number(year)] = target.asset;
	}
	return vintages;
};

export const BOUNDARY_CATALOG = Object.fromEntries(
	BOUNDARY_TYPES.map((type) => {
		const family: BoundaryFamily = CATALOG[type];
		return [
			type,
			{
				releases: family.releases,
				properties: familyProperties(family),
				vintages: familyVintages(family),
				propertyVintages: Object.fromEntries(
					Object.entries(familyVintages(family)).map(
						([year, url]) => [year, propertiesAsset(url)],
					),
				) as Record<number, string>,
			},
		];
	}),
) as Record<
	BoundaryType,
	{
		releases: readonly BoundaryRelease[];
		properties: BoundaryProperties;
		vintages: Record<number, string>;
		propertyVintages: Record<number, string>;
	}
>;

/** The vintages a geography has boundary files for, newest first. */
export const boundaryYears = (type: BoundaryType): number[] =>
	Object.keys(BOUNDARY_CATALOG[type].vintages)
		.map(Number)
		.sort((a, b) => b - a);

// Each release names its own code and name key, so a file's code property
// identifies both its geography and the matching name key in the same file.
const CODE_KEY_INDEX = new Map<string, { type: BoundaryType; nameKey: string }>(
	BOUNDARY_TYPES.flatMap((type) => {
		const { code, name } = BOUNDARY_CATALOG[type].properties;
		return code.map(
			(key, index) =>
				[key, { type, nameKey: name[index] ?? name[0] }] as const,
		);
	}),
);

/** The geography a boundary file belongs to, from the code property it carries. */
export const boundaryTypeForCodeKey = (
	codeKey: string,
): BoundaryType | undefined => CODE_KEY_INDEX.get(codeKey)?.type;

/** The name property paired with a code property in the same boundary file. */
export const nameKeyForCodeKey = (codeKey: string): string | undefined =>
	CODE_KEY_INDEX.get(codeKey)?.nameKey;

// The latest year each code property is served for. A property several years
// share, as PCON17CD serves 2010, 2015 and 2017, names one release in all of
// them, so any of those years finds it.
const YEAR_BY_CODE_KEY = new Map<string, number>(
	BOUNDARY_TYPES.flatMap((type) => {
		const { releases, vintages } = BOUNDARY_CATALOG[type];
		return Object.entries(vintages).flatMap(([year, asset]) => {
			const release = releases.find((entry) => entry.asset === asset);
			return release
				? [[String(release.codeKey), Number(year)] as const]
				: [];
		});
	}).sort(([, left], [, right]) => left - right),
);

/** The boundary year a file is served for, from the code property it carries. */
export const boundaryYearForCodeKey = (codeKey: string): number | undefined =>
	YEAR_BY_CODE_KEY.get(codeKey);
