import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	type SchemaColumn,
	type SchemaTable,
	type SchemaTableSummary,
	groupOf,
	namesIn,
	sampleCell,
} from "./schema";

const ATLAS = join(
	/* turbopackIgnore: true */ process.cwd(),
	"data/build/atlas.sqlite",
);

const SAMPLE_ROWS = 4;

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Documented tables and views, leaving out the ones for the atlas's own use. */
export const readSchemaFrom = (db: DatabaseSync): SchemaTable[] => {
	const listed = db
		.prepare(
			`SELECT t.name, t.kind, t.audience, t.description, m.sql
			 FROM schema_table t JOIN sqlite_master m ON m.name = t.name
			 WHERE t.audience IN ('core', 'reference') ORDER BY t.name`,
		)
		.all() as {
		name: string;
		kind: "table" | "view";
		audience: "core" | "reference";
		description: string;
		sql: string;
	}[];
	const names = new Set(listed.map(({ name }) => name));
	const descriptions = new Map(
		(
			db
				.prepare(
					"SELECT table_name, column_name, description FROM schema_column",
				)
				.all() as {
				table_name: string;
				column_name: string;
				description: string;
			}[]
		).map((row) => [
			`${row.table_name}.${row.column_name}`,
			row.description,
		]),
	);
	const tables = listed.map(
		({ name, kind, audience, description, sql }): SchemaTable => {
			const keys = new Map(
				(
					db
						.prepare(`PRAGMA foreign_key_list(${quoted(name)})`)
						.all() as { from: string; table: string; to: string }[]
				)
					.filter(({ table }) => names.has(table))
					.map((key) => [
						key.from,
						{ table: key.table, column: key.to ?? "id" },
					]),
			);
			const columns = (
				db.prepare(`PRAGMA table_info(${quoted(name)})`).all() as {
					name: string;
					type: string;
					pk: number;
				}[]
			).map((column): SchemaColumn => ({
				name: column.name,
				type: column.type,
				description: descriptions.get(`${name}.${column.name}`) ?? "",
				primaryKey: column.pk > 0,
				references: keys.get(column.name) ?? null,
			}));
			const statement = db.prepare(
				`SELECT * FROM ${quoted(name)} LIMIT ${SAMPLE_ROWS}`,
			);
			statement.setReadBigInts(true);
			const sample = (statement.all() as Record<string, unknown>[]).map(
				(row) =>
					columns.map((column) => {
						const value = row[column.name];
						return sampleCell(
							typeof value === "bigint" &&
								Number.isSafeInteger(Number(value))
								? Number(value)
								: value,
						);
					}),
			);
			return {
				name,
				kind,
				group: groupOf(name, audience),
				// "View: the safe way" reads "The safe way" beside the kind.
				description: description.replace(
					/^View: (.)/,
					(_, first: string) => first.toUpperCase(),
				),
				columnCount: columns.length,
				rows:
					kind === "view"
						? null
						: Number(
								(
									db
										.prepare(
											`SELECT count(*) AS n FROM ${quoted(name)}`,
										)
										.get() as { n: number }
								).n,
							),
				columns,
				referencedBy: [],
				builtFrom: kind === "view" ? namesIn(sql, names, name) : [],
				sample,
			};
		},
	);
	const byName = new Map(tables.map((table) => [table.name, table]));
	for (const { name, columns } of tables)
		for (const { references } of columns) {
			const users =
				references && references.table !== name
					? byName.get(references.table)?.referencedBy
					: undefined;
			if (users && !users.includes(name)) users.push(name);
		}
	return tables;
};

let cached: SchemaTable[] | null | undefined;

/** The schema of the build on this machine, or null when there is none. */
export const readSchema = (): SchemaTable[] | null => {
	if (cached !== undefined) return cached;
	if (!existsSync(ATLAS)) return null;
	const db = new DatabaseSync(ATLAS, { readOnly: true });
	try {
		cached = readSchemaFrom(db);
	} catch (error) {
		// A build from before the database documented itself has no schema_*.
		console.warn("The download page has no schema to show:", error);
		cached = null;
	} finally {
		db.close();
	}
	return cached;
};

export const summarise = ({
	name,
	kind,
	group,
	columnCount,
	rows,
}: SchemaTable): SchemaTableSummary => ({
	name,
	kind,
	group,
	columnCount,
	rows,
});
