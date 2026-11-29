import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
	CROSSWALK_EDGE_CHANGES,
	CROSSWALK_EDGE_RELATIONS,
	SERIES_GAP_REASONS,
	codeCheckSql,
	codeOf,
	decodeSql,
	nameOf,
} from "@uk-data-atlas/atlas-db";

it("keeps the stored codes of every vocabulary", () => {
	// Stored files hold these numbers, so a name keeps its code for good.
	expect(
		SERIES_GAP_REASONS.map((name) => [
			codeOf(SERIES_GAP_REASONS, name),
			name,
		]),
	).toEqual([
		[1, "not-carried"],
		[2, "unmeasured-split"],
		[3, "better-route"],
		[4, "missing-input"],
		[5, "not-combinable"],
		[6, "no-weight"],
		[7, "best-fit-straddler"],
		[8, "ambiguous-membership"],
		[9, "weights-do-not-sum"],
		[10, "no-denominator"],
	]);
	expect(CROSSWALK_EDGE_RELATIONS).toEqual([
		"within",
		"straddles",
		"indeterminate",
	]);
	expect(CROSSWALK_EDGE_CHANGES).toEqual([
		"unchanged",
		"split",
		"merged",
		"complex",
	]);
});

it("turns codes and names into each other and refuses others", () => {
	expect(codeOf(CROSSWALK_EDGE_CHANGES, "merged")).toBe(3);
	expect(nameOf(CROSSWALK_EDGE_CHANGES, 3)).toBe("merged");
	expect(() => codeOf(CROSSWALK_EDGE_CHANGES, "gone" as "split")).toThrow();
	expect(() => nameOf(CROSSWALK_EDGE_CHANGES, 0)).toThrow();
	expect(() => nameOf(CROSSWALK_EDGE_CHANGES, 5)).toThrow();
	expect(() => nameOf(CROSSWALK_EDGE_CHANGES, 1.5)).toThrow();
});

it("checks and decodes codes in SQL, keeping NULL", () => {
	const database = new DatabaseSync(":memory:");
	database.exec(
		`CREATE TABLE t (c INTEGER CHECK (${codeCheckSql(CROSSWALK_EDGE_RELATIONS, "c")})) STRICT`,
	);
	database.exec("INSERT INTO t VALUES (1), (3), (NULL)");
	expect(() => database.exec("INSERT INTO t VALUES (4)")).toThrow();
	expect(() => database.exec("INSERT INTO t VALUES (0)")).toThrow();
	expect(
		database
			.prepare(
				`SELECT ${decodeSql(CROSSWALK_EDGE_RELATIONS, "c")} AS name FROM t ORDER BY rowid`,
			)
			.all()
			.map((row) => row.name),
	).toEqual(["within", "indeterminate", null]);
});
