import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
	fromMicrodegrees,
	microdegreesSql,
	toMicrodegrees,
} from "@uk-data-atlas/atlas-db";

it("rounds to the nearest microdegree, or outward when asked", () => {
	expect(toMicrodegrees(-2.2426304999)).toBe(-2242630);
	expect(toMicrodegrees(53.4807593)).toBe(53480759);
	expect(toMicrodegrees(-1.1234567, Math.floor)).toBe(-1123457);
	expect(toMicrodegrees(52.0000001, Math.ceil)).toBe(52000001);
	expect(() => toMicrodegrees(Number.NaN)).toThrow();
});

it("decodes to within half a microdegree of the original", () => {
	for (const degrees of [
		-8.649, -0.09492643187884209, 51.5202528722781, 60.86,
	])
		expect(
			Math.abs(fromMicrodegrees(toMicrodegrees(degrees)) - degrees),
		).toBeLessThanOrEqual(0.5e-6);
});

it("gives the same degrees in SQL as in code", () => {
	const db = new DatabaseSync(":memory:");
	try {
		for (const value of [-1123457, 51520253, 0, 60860000]) {
			const row = db
				.prepare(`SELECT ${microdegreesSql("?")} AS degrees`)
				.get(value);
			expect(row!.degrees).toBe(fromMicrodegrees(value));
		}
	} finally {
		db.close();
	}
});
