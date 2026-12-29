/**
 * The worked examples on the download page. Each holds the query it shows and
 * the rows that query returns on the full database, so the page can print both.
 * `tests/built/download/examples.test.ts` runs every query against the build
 * and fails when a figure here no longer matches it.
 */

export type Cell = string | number | null;

export interface Query {
	sql: string;
	/** Every row the query returns, in column order. */
	rows: readonly (readonly Cell[])[];
}

/**
 * Manchester Central was redrawn in 2024, so every result before then is a
 * notional estimate on the new boundary.
 */
export const SEAT: Query = {
	sql: `SELECT v.period, v.method,
  round(100.0 * v.value / t.value, 1) AS labour_share
FROM v_observation v
JOIN v_observation t
  ON t.dataset = v.dataset AND t.area_code = v.area_code
 AND t.release = v.release AND t.period = v.period
 AND t.measure = 'valid-votes'
WHERE v.dataset = 'general-election'
  AND v.measure = 'party-votes'
  AND v.members = 'party=lab'
  AND v.area_code = 'E14001352'
ORDER BY v.period;`,
	rows: [
		["2010-05-06", "modelled", 52.5],
		["2015-05-07", "modelled", 59.6],
		["2017-06-08", "modelled", 73.2],
		["2019-12-12", "modelled", 65.7],
		["2024-07-04", "published", 50.8],
	],
};

/** One place inside the next, from a country to a neighbourhood. */
export const ZOOM_FIGURES: Query = {
	sql: `WITH people AS (
  SELECT geography, area_code, value
  FROM v_observation_default
  WHERE measure = 'population' AND members = 'sex=all' AND period = '2024'
    AND release IN ('2026-05-uk-bgc', '2021-12-ew-bgc-v5')
)
SELECT 'England' AS place, sum(value) AS population FROM people
WHERE geography = 'localAuthority' AND area_code LIKE 'E%'
UNION ALL
SELECT 'North West', sum(value) FROM people
WHERE geography = 'localAuthority' AND (
  area_code BETWEEN 'E06000006' AND 'E06000009'
  OR area_code IN ('E06000049', 'E06000050', 'E06000063', 'E06000064')
  OR area_code BETWEEN 'E07000117' AND 'E07000128'
  OR area_code BETWEEN 'E08000001' AND 'E08000015')
UNION ALL
SELECT 'Manchester', value FROM people
WHERE geography = 'localAuthority' AND area_code = 'E08000003'
UNION ALL
SELECT 'Piccadilly', value FROM people
WHERE geography = 'ward' AND area_code = 'E05011376'
UNION ALL
SELECT 'Manchester 055B', value FROM people
WHERE geography = 'lsoa' AND area_code = 'E01033653';`,
	rows: [
		["England", 58620101],
		["North West", 7737414],
		["Manchester", 589670],
		["Piccadilly", 16888],
		["Manchester 055B", 2287],
	],
};

/**
 * Ward counts converted to constituencies across three sets of boundaries,
 * then compared with counts published for those constituencies.
 */
export const ESTIMATE_TEST: Query = {
	sql: `SELECT compared,
  round(100 * median_relative, 2) AS half_within,
  round(100 * p95_relative, 2) AS most_within,
  round(100 * max_relative, 2) AS all_within
FROM conversion_backtest
WHERE case_id = 'chain-ward-constituency-2019-2024'
  AND value_class = 'split';`,
	rows: [[530, 0.17, 0.92, 3.24]],
};

/** Five postcodes matched to their areas and to figures for those areas. */
export const POSTCODES: Query = {
	sql: `SELECT p.postcode, w.name AS ward, h.area_name AS council,
  d.value AS deprivation_decile, h.value AS price_to_earnings
FROM postcode_decoded p
JOIN v_area_version w
  ON w.code = p.ward_2026_05_uk_bgc_code
 AND w.geography = 'ward' AND w.release = '2026-05-uk-bgc'
JOIN v_observation_default d
  ON d.area_code = p.lsoa_2021_12_ew_bgc_v5_code
 AND d.measure = 'imd-decile' AND d.period = '2025'
 AND d.geography = 'lsoa' AND d.release = '2021-12-ew-bgc-v5'
JOIN v_observation_default h
  ON h.area_code = p.local_authority_2026_05_uk_bgc_code
 AND h.measure = 'house-price-to-earnings-ratio' AND h.period = '2025'
 AND h.geography = 'localAuthority' AND h.release = '2026-05-uk-bgc'
WHERE p.postcode IN ('BN11EE', 'CB23QZ', 'LS11UR', 'M11AE', 'PL12AA')
ORDER BY p.postcode;`,
	rows: [
		["BN11EE", "West Hill & North Laine", "Brighton and Hove", 2, 10.55],
		["CB23QZ", "Market", "Cambridge", 8, 11.23],
		["LS11UR", "Little London & Woodhouse", "Leeds", 3, 6.54],
		["M11AE", "Piccadilly", "Manchester", 5, 6.75],
		["PL12AA", "St Peter and the Waterfront", "Plymouth", 3, 6.39],
	],
};

/** One converted figure with the terms and credit stored beside it. */
export const SOURCED: Query = {
	sql: `SELECT round(o.value, 1) AS value, o.method, o.dataset,
  t.licences, t.commercial_use, t.attribution
FROM v_observation_default o
JOIN v_series_terms t ON t.series_id = o.series_id
WHERE o.measure = 'fuel-poverty-rate' AND o.period = '2024'
  AND o.geography = 'constituency' AND o.release = '2024-07-uk-bgc'
  AND o.area_code = 'E14001352';`,
	rows: [
		[
			10.2,
			"converted",
			"fuel-poverty",
			"ogl-3.0",
			1,
			"Source: Department for Energy Security and Net Zero; Office for National Statistics. Contains public sector information licensed under the Open Government Licence v3.0. Contains OS data © Crown copyright and database right 2021 and 2024.",
		],
	],
};

export interface Conversation {
	id: string;
	question: string;
	/** What a model says once it has run the query. */
	answer: string;
	/** The part of the result worth listing under the answer. */
	list?: readonly { label: string; value: string }[];
	/** Said after the list. */
	note?: string;
	queries: readonly Query[];
}

export const CONVERSATIONS: readonly Conversation[] = [
	{
		id: "piccadilly",
		question: "How many people live in Piccadilly ward, Manchester?",
		answer: "About 16,900 in mid-2024, up from about 12,200 in 2021. Population isn't published for today's wards, so this is estimated from the small neighbourhoods inside it.",
		list: [
			{ label: "2021", value: "12,237" },
			{ label: "2023", value: "15,849" },
			{ label: "2024", value: "16,888" },
			{ label: "Estimated range, 2024", value: "15,959 to 17,817" },
		],
		queries: [
			{
				sql: `SELECT period, value, lower, upper, method
FROM v_observation_default
WHERE measure = 'population' AND dataset = 'population-lsoa'
  AND geography = 'ward' AND release = '2026-05-uk-bgc'
  AND area_code = 'E05011376' AND period >= '2021'
ORDER BY period;`,
				rows: [
					["2021", 12237, 11625, 12849, "modelled"],
					["2023", 15849, 15056, 16642, "modelled"],
					["2024", 16888, 15959, 17817, "modelled"],
				],
			},
		],
	},
	{
		id: "affordability",
		question: "Where in England are homes least affordable on local pay?",
		answer: "In 2025 these councils had the highest house prices relative to residents' earnings:",
		list: [
			{ label: "Kensington and Chelsea", value: "21.5 times" },
			{ label: "Westminster", value: "16.2 times" },
			{ label: "Hammersmith and Fulham", value: "14.8 times" },
			{ label: "Camden", value: "14.3 times" },
			{ label: "Brent", value: "13.8 times" },
		],
		note: "Median price of an existing home divided by median full-year pay, from the Office for National Statistics.",
		queries: [
			{
				sql: `SELECT area_name, value
FROM v_observation_default
WHERE measure = 'house-price-to-earnings-ratio'
  AND geography = 'localAuthority'
  AND release = '2026-05-uk-bgc' AND period = '2025'
ORDER BY value DESC LIMIT 5;`,
				rows: [
					["Kensington and Chelsea", 21.49],
					["Westminster", 16.16],
					["Hammersmith and Fulham", 14.83],
					["Camden", 14.3],
					["Brent", 13.77],
				],
			},
		],
	},
	{
		id: "allerdale",
		question: "I have old records for Allerdale. What happened to it?",
		answer: "Allerdale was abolished on 1 April 2023. It merged with Carlisle and Copeland to form Cumberland, code E06000063, so your three old codes should all point there.",
		queries: [
			{
				sql: `SELECT f.code, f.name, t.code, t.name, t.effective_date
FROM v_area_change f
JOIN v_area_change t
  ON t.event_id = f.event_id AND t.side = 'to'
WHERE t.name = 'Cumberland' AND f.kind = 'merged'
  AND f.geography = 'localAuthority' AND f.side = 'from'
ORDER BY f.code;`,
				rows: [
					[
						"E07000026",
						"Allerdale",
						"E06000063",
						"Cumberland",
						"2023-04-01",
					],
					[
						"E07000028",
						"Carlisle",
						"E06000063",
						"Cumberland",
						"2023-04-01",
					],
					[
						"E07000029",
						"Copeland",
						"E06000063",
						"Cumberland",
						"2023-04-01",
					],
				],
			},
		],
	},
	{
		id: "deprivation",
		question: "Which parts of Manchester are the most deprived?",
		answer: "By 2025 rank, out of 33,755 neighbourhoods in England where 1 is the most deprived:",
		list: [
			{ label: "Manchester 017D", value: "66th" },
			{ label: "Manchester 009B", value: "93rd" },
			{ label: "Manchester 011D", value: "103rd" },
			{ label: "Manchester 006B", value: "161st" },
			{ label: "Manchester 009G", value: "208th" },
		],
		queries: [
			{
				sql: `SELECT area_code, area_name, value
FROM v_observation_default
WHERE measure = 'imd-rank' AND period = '2025'
  AND area_name LIKE 'Manchester %'
ORDER BY value LIMIT 5;`,
				rows: [
					["E01005189", "Manchester 017D", 66],
					["E01005203", "Manchester 009B", 93],
					["E01005259", "Manchester 011D", 103],
					["E01005205", "Manchester 006B", 161],
					["E01033679", "Manchester 009G", 208],
				],
			},
		],
	},
];

/** What to type into an assistant that can open a local file. */
export const STARTER_PROMPT =
	"Open the SQLite database atlas.sqlite, read only. Read the schema_guide and schema_example tables first, then answer my questions with SQL and show the query you used.";

/** "M11AE" as it is written on an envelope: "M1 1AE". */
export const spacedPostcode = (postcode: string): string =>
	`${postcode.slice(0, -3)} ${postcode.slice(-3)}`;
