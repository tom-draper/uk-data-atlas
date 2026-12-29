import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { GOALS, finderSql, passes } from "@/lib/download/finder";
import { readShowcase } from "@/lib/download/showcase.server";
import {
	SUBJECTS,
	SUBJECT_IDS,
	connectionSql,
	figureOf,
	fingerprintsOf,
	fitOf,
	matchSql,
	matchesOf,
	pointsOf,
} from "@/lib/download/subjects";

const db = new DatabaseSync("data/build/atlas.sqlite", { readOnly: true });
afterAll(() => db.close());

const { finder, councils, places, elections } = readShowcase()!;

describe("download page showcase", () => {
	it("has every council in England", () => {
		expect(finder).toHaveLength(296);
		expect(councils).toHaveLength(296);
	});

	it.each(GOALS)("$label shortlists what its SQL returns", ({ limits }) => {
		const rows = db.prepare(finderSql(limits)).all() as {
			area_code: string;
		}[];
		const shortlist = finder.filter((council) => passes(council, limits));
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.map((row) => row.area_code).sort()).toEqual(
			shortlist.map(({ code }) => code).sort(),
		);
	});

	it.each(SUBJECT_IDS)(
		"has a figure for almost every council on %s",
		(id) => {
			const held = councils.filter(
				(council) => figureOf(council, id) !== null,
			);
			expect(held.length).toBeGreaterThanOrEqual(294);
			expect(SUBJECTS[id].format(figureOf(held[0], id)!)).not.toContain(
				"NaN",
			);
		},
	);

	it("plots the councils its connection SQL returns", () => {
		const rows = db.prepare(connectionSql("degree", "homes")).all();
		const points = pointsOf(councils, "degree", "homes");
		expect(points).toHaveLength(rows.length);
		expect(fitOf(points).r).toBeGreaterThan(0.3);
	});

	it.each(["E06000009", "E08000003"])(
		"matches %s as its SQL does",
		(code) => {
			const rows = db.prepare(matchSql(code)).all() as {
				area_code: string;
				gap: number;
			}[];
			const matches = matchesOf(fingerprintsOf(councils), code);
			expect(matches.map((match) => match.code)).toEqual(
				rows.map((row) => row.area_code),
			);
			expect(matches[0].gap).toBeCloseTo(rows[0].gap, 3);
		},
	);

	it.each(places)("$name covers the periods its tiles name", (place) => {
		const span = (series: readonly (readonly [string, number])[]) => {
			const periods = series.map(([period]) => period);
			expect(new Set(periods).size).toBe(periods.length);
			return [periods[0], periods.at(-1), periods.length];
		};
		expect(span(place.population)).toEqual(["2011", "2024", 14]);
		expect(span(place.housePrice)).toEqual(["1995", "2023", 29]);
		expect(span(place.claimants)).toEqual(["2013-01", "2026-10", 166]);
		expect(span(place.emissions)).toEqual(["2005", "2024", 20]);
		expect(place.life.women.at(-1)![0]).toBe("2022-2024");
		expect(place.life.men.at(-1)![0]).toBe("2022-2024");
		const { total, ...homes } = place.tenure;
		const housed = Object.values(homes).reduce((sum, n) => sum + n, 0);
		expect(Math.abs(housed / total - 1)).toBeLessThan(0.001);
	});

	it("has one entry for each general election since 1918", () => {
		expect(elections).toHaveLength(29);
		expect(elections[0].date.slice(0, 4)).toBe("1918");
		const years = elections.map(({ date }) => date.slice(0, 7));
		expect(new Set(years).size).toBe(29);
	});

	it("matches the published 1983 shares", () => {
		const { votes } = elections.find(({ date }) =>
			date.startsWith("1983"),
		)!;
		const total = Object.values(votes).reduce((sum, n) => sum + n, 0);
		expect((100 * votes.con) / total).toBeCloseTo(42.4, 1);
		expect((100 * votes.lab) / total).toBeCloseTo(27.6, 1);
		expect((100 * votes.lib) / total).toBeCloseTo(25.4, 1);
	});
});
