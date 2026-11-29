/**
 * Closed vocabularies that atlas.sqlite stores as small integers instead of
 * repeating their text on every row. A name's code is its position in its
 * list plus one, so a list only ever grows at its end: reordering or removing
 * a name changes what stored codes mean.
 *
 * Writers turn names into codes with `codeOf`, readers turn them back with
 * `nameOf`, and SQL uses `codeCheckSql` for the column's CHECK and `decodeSql`
 * where a view or an export shows the name.
 */

/** Why a converted series has no value for an area and period. */
export const SERIES_GAP_REASONS = [
	"not-carried",
	"unmeasured-split",
	"better-route",
	"missing-input",
	"not-combinable",
	"no-weight",
	"best-fit-straddler",
	"ambiguous-membership",
	"weights-do-not-sum",
	"no-denominator",
] as const;
export type SeriesGapReasonName = (typeof SERIES_GAP_REASONS)[number];

/** How a crosswalk edge's target area relates to its source area. */
export const CROSSWALK_EDGE_RELATIONS = [
	"within",
	"straddles",
	"indeterminate",
] as const;
export type CrosswalkEdgeRelation = (typeof CROSSWALK_EDGE_RELATIONS)[number];

/** What happened to a crosswalk edge's source area between releases. */
export const CROSSWALK_EDGE_CHANGES = [
	"unchanged",
	"split",
	"merged",
	"complex",
] as const;
export type CrosswalkEdgeChange = (typeof CROSSWALK_EDGE_CHANGES)[number];

/** The stored code for `name`; throws on a name outside the list. */
export const codeOf = <Name extends string>(
	names: readonly Name[],
	name: NoInfer<Name>,
): number => {
	const index = names.indexOf(name);
	if (index < 0)
		throw new Error(`No stored code for ${JSON.stringify(name)}`);
	return index + 1;
};

/** The name a stored code stands for; throws on a code outside the list. */
export const nameOf = <Name extends string>(
	names: readonly Name[],
	code: number,
): Name => {
	const name = names[code - 1];
	if (name === undefined || !Number.isInteger(code))
		throw new Error(`No name for stored code ${code}`);
	return name;
};

/** A CHECK expression that holds for every code in the list, and for NULL. */
export const codeCheckSql = (names: readonly string[], column: string) =>
	`${column} BETWEEN 1 AND ${names.length}`;

/** A SQL expression giving the name for the code in `expression`, or NULL. */
export const decodeSql = (names: readonly string[], expression: string) =>
	`CASE ${expression} ${names
		.map((name, index) => `WHEN ${index + 1} THEN '${name}'`)
		.join(" ")} END`;

/**
 * Every coded column, by table, with its vocabulary. Exports that hand rows to
 * readers without these lists (Parquet) decode them back to names here.
 */
export const CODED_COLUMNS: Readonly<
	Record<string, Readonly<Record<string, readonly string[]>>>
> = {
	series_gap: { reason: SERIES_GAP_REASONS },
	crosswalk_edge: {
		relation: CROSSWALK_EDGE_RELATIONS,
		change: CROSSWALK_EDGE_CHANGES,
	},
};

/**
 * `SELECT` of every column of `table` (as `source`, already quoted), with its
 * coded columns decoded to names, in DuckDB's `* REPLACE` form.
 */
export const decodedSelectSql = (table: string, source: string) => {
	const coded = Object.entries(CODED_COLUMNS[table] ?? {});
	return coded.length === 0
		? `SELECT * FROM ${source}`
		: `SELECT * REPLACE (${coded
				.map(
					([column, names]) =>
						`${decodeSql(names, column)} AS ${column}`,
				)
				.join(", ")}) FROM ${source}`;
};
