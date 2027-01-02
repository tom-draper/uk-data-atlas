import { describe, expect, it } from "vitest";
import {
	MEASURES,
	measureOf,
	type CouncilRow,
	type MeasureId,
} from "@/lib/relationships/measures";
import {
	describe as sentence,
	relate,
	strengthOf,
	ticksBetween,
} from "@/lib/relationships/relate";

const council = (
	name: string,
	figures: Partial<Record<MeasureId, number>>,
): CouncilRow => [
	name,
	name,
	"london",
	MEASURES.map(({ id }) => figures[id] ?? null),
];

describe("relate", () => {
	it("fits a line and measures each council against it", () => {
		const { points, correlation, lineAt } = relate(
			[
				council("a", { degree: 10, leave: 60 }),
				council("b", { degree: 20, leave: 56 }),
				council("c", { degree: 30, leave: 40 }),
				council("none", { degree: 40 }),
			],
			"degree",
			"leave",
		);
		expect(points.map(({ council }) => council[0])).toEqual([
			"a",
			"b",
			"c",
		]);
		expect(correlation).toBeCloseTo(-0.945, 3);
		expect(lineAt(20)).toBeCloseTo(52);
		expect(points[1]!.above).toBeGreaterThan(0);
		expect(points[0]!.above).toBeCloseTo(points[2]!.above);
	});

	it("correlates house prices by their multiples", () => {
		const { correlation } = relate(
			[
				council("a", { pay: 1, "house-price": 100_000 }),
				council("b", { pay: 2, "house-price": 200_000 }),
				council("c", { pay: 3, "house-price": 400_000 }),
			],
			"pay",
			"house-price",
		);
		expect(correlation).toBeCloseTo(1);
	});

	it("finds no link in a measure that never changes", () => {
		const { correlation, points } = relate(
			[
				council("a", { pay: 1, leave: 50 }),
				council("b", { pay: 2, leave: 50 }),
			],
			"pay",
			"leave",
		);
		expect(correlation).toBe(0);
		expect(points.map(({ above }) => above)).toEqual([0, 0]);
	});
});

it("grades a link by its size, not its direction", () => {
	expect([-0.74, 0.45, -0.25, 0.1].map(strengthOf)).toEqual([
		"strong",
		"clear",
		"weak",
		"none",
	]);
});

it("says which way two measures move", () => {
	const poverty = measureOf("child-poverty");
	const life = measureOf("life-expectancy");
	const prices = measureOf("house-price");
	expect(sentence(poverty, life, -0.68)).toBe(
		"Where child poverty is higher, life expectancy tends to be lower.",
	);
	expect(sentence(prices, life, 0.5)).toBe(
		"Where house prices are higher, life expectancy tends to be higher.",
	);
	expect(sentence(life, prices, 0.5)).toBe(
		"Where life expectancy is higher, house prices tend to be higher.",
	);
	expect(sentence(poverty, life, 0.1)).toBe(
		"There is little link between child poverty and life expectancy.",
	);
});

it("marks axes at round figures", () => {
	expect(ticksBetween(measureOf("leave"), 21, 76)).toEqual([
		30, 40, 50, 60, 70,
	]);
	expect(
		ticksBetween(
			measureOf("house-price"),
			Math.log10(130_000),
			Math.log10(2_600_000),
		),
	).toEqual([200_000, 500_000, 1_000_000, 2_000_000]);
});
