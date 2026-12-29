import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import {
	CONVERSATIONS,
	ESTIMATE_TEST,
	POSTCODES,
	SEAT,
	SOURCED,
	type Query,
	ZOOM_FIGURES,
} from "@/lib/download/examples";

const db = new DatabaseSync("data/build/atlas.sqlite", { readOnly: true });
afterAll(() => db.close());

const queries: [string, Query][] = [
	["seat", SEAT],
	["postcodes", POSTCODES],
	["sourced", SOURCED],
	["zoom", ZOOM_FIGURES],
	["estimate test", ESTIMATE_TEST],
	...CONVERSATIONS.flatMap(({ id, queries }) =>
		queries.map((query, i): [string, Query] => [`${id} ${i + 1}`, query]),
	),
];

/** The page prints results as rounded figures, so compare them that way. */
const rounded = (rows: readonly (readonly unknown[])[]) =>
	rows.map((row) =>
		row.map((cell) =>
			typeof cell === "number" ? Number(cell.toFixed(1)) : cell,
		),
	);

describe("download page examples", () => {
	it.each(queries)("%s returns the rows on the page", (_name, query) => {
		const statement = db.prepare(query.sql);
		// Two columns of one query may share a name, so read them by position.
		statement.setReturnArrays(true);
		const rows = statement.all() as unknown as unknown[][];
		expect(rounded(rows)).toEqual(rounded(query.rows));
	});
});
