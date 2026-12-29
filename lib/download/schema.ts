/** The shape of the database, as the explorer on the download page shows it. */

export type SampleCell = string | number | null;

export interface SchemaColumn {
	name: string;
	/** Empty where SQLite gives a view's column no type. */
	type: string;
	description: string;
	primaryKey: boolean;
	/** The table and column a foreign key points at. */
	references: { table: string; column: string } | null;
}

/** What the table list needs, small enough to send with the page. */
export interface SchemaTableSummary {
	name: string;
	kind: "table" | "view";
	group: SchemaGroup;
	columnCount: number;
	/** Null for a view, which stores no rows. */
	rows: number | null;
}

export interface SchemaTable extends SchemaTableSummary {
	description: string;
	columns: SchemaColumn[];
	/** Tables with a foreign key to this one. */
	referencedBy: string[];
	/** The tables and views a view reads. */
	builtFrom: string[];
	/** The first rows, cells in column order. */
	sample: SampleCell[][];
}

/** The groups in the order the explorer lists them. */
export const SCHEMA_GROUPS = [
	"Statistics",
	"Areas and boundaries",
	"Crosswalks",
	"Postcodes",
	"Elections",
	"Sources and licences",
	"Built-in documentation",
	"Supporting detail",
] as const;

export type SchemaGroup = (typeof SCHEMA_GROUPS)[number];

/** The first match wins, so the narrower names come first. */
const GROUP_RULES: readonly [RegExp, SchemaGroup][] = [
	[/^(schema_|search$)/, "Built-in documentation"],
	[/licence|source|attribution|terms/, "Sources and licences"],
	[/^(v_)?(contest|candidacy|election|party)/, "Elections"],
	[/postcode/, "Postcodes"],
	[/crosswalk|^weight_basis$/, "Crosswalks"],
	[/^(v_)?area_period_change$/, "Statistics"],
	[/^(v_)?(area|geography|boundary|place)(_|$)/, "Areas and boundaries"],
];

/**
 * The group a table is listed under. Reference tables back up the core ones,
 * so they are kept apart whatever they are about.
 */
export const groupOf = (
	name: string,
	audience: "core" | "reference",
): SchemaGroup =>
	audience === "reference"
		? "Supporting detail"
		: (GROUP_RULES.find(([pattern]) => pattern.test(name))?.[1] ??
			"Statistics");

const MAX_CELL = 90;

/** A stored value as a short cell: long text is cut and a blob is measured. */
export const sampleCell = (value: unknown): SampleCell => {
	if (value === null || value === undefined) return null;
	if (typeof value === "number") return value;
	if (typeof value === "bigint") return value.toString();
	if (value instanceof Uint8Array)
		return `(${value.byteLength.toLocaleString("en-GB")} bytes)`;
	const text = String(value);
	return text.length > MAX_CELL
		? `${text.slice(0, MAX_CELL - 1).trimEnd()}…`
		: text;
};

/** The names a view's definition mentions, itself left out. */
export const namesIn = (
	sql: string,
	names: ReadonlySet<string>,
	self: string,
): string[] =>
	[...new Set(sql.match(/\b[a-z][a-z0-9_]*\b/g) ?? [])]
		.filter((word) => word !== self && names.has(word))
		.sort();

/** Tables whose name matches come before those with only a matching column. */
export const searchTables = <T extends { name: string }>(
	tables: readonly T[],
	query: string,
	columnsOf: (table: T) => readonly string[],
): T[] => {
	const words = query
		.toLowerCase()
		.split(/[\s_]+/)
		.filter(Boolean);
	if (words.length === 0) return [...tables];
	const matches = (text: string) =>
		words.every((word) => text.toLowerCase().includes(word));
	const byName = tables.filter(({ name }) => matches(name));
	const named = new Set(byName.map(({ name }) => name));
	return [
		...byName,
		...tables.filter(
			(table) => !named.has(table.name) && columnsOf(table).some(matches),
		),
	];
};
