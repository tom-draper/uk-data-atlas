import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import {
	COLUMNS,
	COLUMN_IDS,
	CUSTOMERS,
	RETIRED,
	enrichSql,
} from "@/lib/download/enrich";

const db = new DatabaseSync("data/build/atlas.sqlite", { readOnly: true });
db.exec("CREATE TEMP TABLE customers (postcode TEXT, orders INTEGER)");
const insert = db.prepare("INSERT INTO customers VALUES (?, ?)");
for (const customer of CUSTOMERS) insert.run(...customer);
afterAll(() => db.close());

const rowsOf = (sql: string) =>
	db
		.prepare(sql)
		.all()
		.map((row) => Object.values(row));

describe("bring your own data", () => {
	it.each(COLUMN_IDS)("%s holds what the query adds", (id) => {
		expect(rowsOf(enrichSql([id]))).toEqual(
			CUSTOMERS.map((customer, i) => [
				...customer,
				COLUMNS[id].values[i],
			]),
		);
	});

	it("adds every column at once", { timeout: 30_000 }, () => {
		expect(rowsOf(enrichSql(COLUMN_IDS))).toEqual(
			CUSTOMERS.map((customer, i) => [
				...customer,
				...COLUMN_IDS.map((id) => COLUMNS[id].values[i]),
			]),
		);
	});

	it("includes a postcode that has been withdrawn", () => {
		const { terminated } = db
			.prepare(
				"SELECT terminated FROM postcode_decoded WHERE postcode = ?",
			)
			.get(RETIRED.postcode.replace(" ", "")) as { terminated: number };
		expect(String(terminated).slice(0, 4)).toBe(RETIRED.since);
	});
});
