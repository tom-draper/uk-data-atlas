import { describe, expect, it } from "vitest";
import { findAtlasMap } from "@/lib/atlas/pages";
import { MAP_STEPS, rankingMapKey, valueSteps } from "@/lib/atlas/rankingMap";
import type { MapRanking, RankedArea } from "@/lib/atlas/rankings";
import { type RankingBoundary, withShapes } from "@/lib/atlas/rankingShapes";

const area = (code: string, value: number, winner?: string): RankedArea => ({
	code,
	name: code,
	district: "E07000001",
	value,
	...(winner ? { extra: [winner] } : {}),
});

const ranking = (areas: RankedArea[], columns?: MapRanking["columns"]) =>
	({ level: "ward", areas, ...(columns ? { columns } : {}) }) as MapRanking;

const boundary = (year: number, codes: string[]): RankingBoundary => ({
	year,
	tiles: { href: `/${year}.pmtiles`, minZoom: 0, maxZoom: 9 },
	ids: new Map(codes.map((code, index) => [code, index])),
});

describe("the steps of a map's shades", () => {
	it("share the areas out evenly, highest first", () => {
		const steps = valueSteps(Array.from({ length: 60 }, (_, i) => i));
		expect(steps[59]).toBe(0);
		expect(steps[0]).toBe(MAP_STEPS - 1);
		for (let step = 0; step < MAP_STEPS; step += 1)
			expect(steps.filter((each) => each === step)).toHaveLength(10);
	});

	it("keep equal values together and leave no step empty", () => {
		const steps = valueSteps([0, 0, 0, 0, 0, 0, 0, 0, 5, 9]);
		expect(new Set(steps.slice(0, 8)).size).toBe(1);
		expect([...new Set(steps)].sort()).toEqual(
			[...new Set(steps)].map((_, index) => index),
		);
	});

	it("is one step where every area is equal", () => {
		expect(valueSteps([3, 3, 3])).toEqual([0, 0, 0]);
	});
});

describe("a map's key", () => {
	it("gives each step's range, with its unit once", () => {
		const { entries, byWinner } = rankingMapKey(
			findAtlasMap("population-density")!,
			ranking([area("A", 20), area("B", 4)]),
			[area("A", 20), area("B", 4)],
		);
		expect(byWinner).toBe(false);
		expect(entries.map(({ label }) => label)).toEqual([
			"20 per km²",
			"4 per km²",
		]);
		const many = Array.from({ length: 12 }, (_, i) => area(`${i}`, i + 1));
		expect(
			rankingMapKey(
				findAtlasMap("population-density")!,
				ranking(many),
				many,
			).entries[0]!.label,
		).toBe("11 to 12 per km²");
	});

	it("counts the areas each party won, with the rest last", () => {
		const areas = [
			area("A", 9, "Speaker"),
			area("B", 8, "SNP"),
			area("C", 7, "TUV"),
			area("D", 6, "Reform UK"),
			area("E", 5, "SNP"),
		];
		const { entries, keyOf } = rankingMapKey(
			findAtlasMap("general-election")!,
			ranking(areas, [{ label: "Winner", format: "text" }]),
			areas,
		);
		expect(entries.map(({ label }) => label)).toEqual([
			"SNP 2",
			"Reform UK 1",
			"Other 2",
		]);
		expect(new Set(entries.map(({ colour }) => colour)).size).toBe(3);
		expect(keyOf).toEqual([2, 0, 2, 1, 0]);
	});
});

describe("the boundaries a ranking is drawn from", () => {
	it("are the nearest release of those that hold every area", () => {
		const { tiles, areas } = withShapes(
			ranking([area("A", 2), area("B", 1)]),
			[2019, 2022, 2024].map((year) => boundary(year, ["B", "A"])),
			2023,
		);
		expect(tiles?.map(({ href }) => href)).toEqual(["/2022.pmtiles"]);
		expect(areas.map(({ shape }) => shape)).toEqual([
			[0, 1],
			[0, 0],
		]);
	});

	it("add another release for the areas the first lacks", () => {
		const { tiles, areas } = withShapes(
			ranking([area("A", 3), area("B", 2), area("C", 1), area("X", 0)]),
			[boundary(2024, ["A"]), boundary(2019, ["B", "C"])],
			2024,
		);
		expect(tiles).toHaveLength(2);
		expect(areas.map(({ shape }) => shape)).toEqual([
			[1, 0],
			[0, 0],
			[0, 1],
			undefined,
		]);
	});

	it("leave a ranking no release holds without a map", () => {
		expect(
			withShapes(ranking([area("A", 1)]), [boundary(2024, ["B"])], 2024)
				.tiles,
		).toBeUndefined();
	});
});
