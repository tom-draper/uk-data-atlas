/**
 * The spreadsheet example on the download page: a customer file, the columns
 * the database can add to it, and the query that adds them. The tests in
 * `tests/built/download/enrich.test.ts` run that query and compare its rows.
 */

/** Stands in for a reader's own file. The orders are made up. */
export const CUSTOMERS: readonly (readonly [string, number])[] = [
	["BN1 1EE", 14],
	["CB2 3QZ", 3],
	["LS1 1UR", 8],
	["M1 1AE", 21],
	["NR1 1BU", 5],
	["PL1 2AA", 11],
];

/** A postcode in the file that Royal Mail has withdrawn, and when. */
export const RETIRED = { postcode: "NR1 1BU", since: "1997" };

export type ColumnId =
	"council" | "ward" | "seat" | "deprivation" | "fuel" | "homes";

export interface AddedColumn {
	label: string;
	/** What the figure describes, and when. */
	about: string;
	select: string;
	join: string;
	/** One value for each customer. */
	values: readonly (string | number)[];
	format?: (value: number) => string;
}

const area = (alias: string, column: string) =>
	`LEFT JOIN v_area_version ${alias} ON ${alias}.area_version_id = p.${column}`;

const figure = (
	alias: string,
	measure: string,
	period: string,
	geography: string,
	release: string,
	column: string,
) =>
	`LEFT JOIN v_observation_default ${alias}
  ON ${alias}.area_code = p.${column}
 AND ${alias}.measure = '${measure}' AND ${alias}.period = '${period}'
 AND ${alias}.geography = '${geography}' AND ${alias}.release = '${release}'`;

export const COLUMNS: Readonly<Record<ColumnId, AddedColumn>> = {
	council: {
		label: "Council",
		about: "May 2026",
		select: "council.name AS council",
		join: area("council", "local_authority_2026_05_uk_bgc_area_id"),
		values: [
			"Brighton and Hove",
			"Cambridge",
			"Leeds",
			"Manchester",
			"Norwich",
			"Plymouth",
		],
	},
	ward: {
		label: "Ward",
		about: "May 2026",
		select: "ward.name AS ward",
		join: area("ward", "ward_2026_05_uk_bgc_area_id"),
		values: [
			"West Hill & North Laine",
			"Market",
			"Little London & Woodhouse",
			"Piccadilly",
			"Thorpe Hamlet",
			"St Peter and the Waterfront",
		],
	},
	seat: {
		label: "Constituency",
		about: "2024 seats",
		select: "seat.name AS constituency",
		join: area("seat", "constituency_2024_07_uk_bgc_area_id"),
		values: [
			"Brighton Pavilion",
			"Cambridge",
			"Leeds Central and Headingley",
			"Manchester Central",
			"Norwich South",
			"Plymouth Sutton and Devonport",
		],
	},
	deprivation: {
		label: "Deprivation decile",
		about: "Neighbourhood, 2025",
		select: "deprivation.value AS deprivation_decile",
		join: figure(
			"deprivation",
			"imd-decile",
			"2025",
			"lsoa",
			"2021-12-ew-bgc-v5",
			"lsoa_2021_12_ew_bgc_v5_code",
		),
		values: [2, 8, 3, 5, 4, 3],
	},
	fuel: {
		label: "Homes in fuel poverty",
		about: "Neighbourhood, 2024",
		select: "round(fuel.value, 1) AS fuel_poverty",
		join: figure(
			"fuel",
			"fuel-poverty-rate",
			"2024",
			"lsoa",
			"2021-12-ew-bgc-v5",
			"lsoa_2021_12_ew_bgc_v5_code",
		),
		values: [12.7, 12.7, 15.6, 10.2, 8.6, 15.8],
		format: (value) => `${value.toFixed(1)}%`,
	},
	homes: {
		label: "Home price to pay",
		about: "Council, 2025",
		select: "homes.value AS price_to_pay",
		join: figure(
			"homes",
			"house-price-to-earnings-ratio",
			"2025",
			"localAuthority",
			"2026-05-uk-bgc",
			"local_authority_2026_05_uk_bgc_code",
		),
		values: [10.55, 11.23, 6.54, 6.75, 6.66, 6.39],
		format: (value) => `${value.toFixed(1)}×`,
	},
};

export const COLUMN_IDS = Object.keys(COLUMNS) as ColumnId[];

/** Reads the reader's file into a temporary table, in the sqlite3 shell. */
export const IMPORT = ".import --csv --schema temp customers.csv customers";

/**
 * The query that adds these columns to the file, in the order given. The file's
 * postcodes are looked up once, first, which keeps it fast on a long file.
 */
export const enrichSql = (added: readonly ColumnId[]) =>
	[
		"WITH places AS MATERIALIZED (",
		"  SELECT * FROM postcode_decoded WHERE postcode IN (",
		"    SELECT replace(postcode, ' ', '') FROM customers)",
		")",
		`SELECT ${["c.postcode", "c.orders", ...added.map((id) => COLUMNS[id].select)].join(",\n  ")}`,
		"FROM customers c",
		"LEFT JOIN places p ON p.postcode = replace(c.postcode, ' ', '')",
		...added.map((id) => COLUMNS[id].join),
		"ORDER BY c.postcode;",
	].join("\n");
