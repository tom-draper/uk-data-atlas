import polygonClipping from "polygon-clipping";
import { describe, expect, it } from "vitest";
import * as clipping from "../src/index";
import type { MultiPolygon, Ring } from "@uk-data-atlas/geography";

const OPERATIONS = ["union", "intersection", "xor", "difference"] as const;

const randomFrom = (seed: number) => () =>
	(seed = (seed * 48271) % 2147483647) / 2147483647;

/**
 * Shapes prone to the sweep's hard cases: points on a coarse grid share
 * vertices and edges, tangled rings cross themselves, and the odd point sits
 * a rounding error from another.
 */
const shapesFrom = (random: () => number) => {
	const grid = [3, 6, 20, 1e3, 1e9][Math.floor(random() * 5)]!;
	const snap = (value: number) => Math.round(value * grid) / grid;
	const jitter = () => (random() < 0.1 ? (random() - 0.5) * 1e-15 : 0);
	const ring = (x: number, y: number): Ring => {
		const count = 1 + Math.floor(random() * (random() < 0.1 ? 60 : 9));
		const star = random() < 0.5;
		const points: Ring = Array.from({ length: count }, (_, index) => {
			if (!star)
				return [snap(random()) + jitter(), snap(random()) + jitter()];
			const angle = (index / count) * 2 * Math.PI;
			const radius = 0.2 + 0.3 * random();
			return [
				snap(x + radius * Math.cos(angle)),
				snap(y + radius * Math.sin(angle)),
			];
		});
		return random() < 0.7 ? [...points, [...points[0]!]] : points;
	};
	return (): MultiPolygon =>
		Array.from({ length: Math.floor(random() * 4) }, () => {
			const x = random();
			const y = random();
			return Array.from({ length: 1 + Math.floor(random() * 2.4) }, () =>
				ring(x, y),
			);
		});
};

// Which of 0 and -0 a merged point keeps is the one thing not reproduced.
const plainZeros = (geometry: MultiPolygon) =>
	geometry.map((polygon) =>
		polygon.map((ring) => ring.map(([x, y]) => [x + 0, y + 0])),
	);

const outcome = (clip: () => MultiPolygon) => {
	try {
		return plainZeros(clip());
	} catch (error) {
		// The library numbers segments from a counter every clip shares.
		return (error as Error).message.replace(/segment #\d+ /g, "segment ");
	}
};

describe("the clipping kernel", () => {
	it.each([1, 2, 3, 4])(
		"gives polygon-clipping's results bit for bit, seed %i",
		(seed) => {
			const random = randomFrom(seed);
			for (let round = 0; round < 60; round += 1) {
				const shape = shapesFrom(random);
				const [first, ...others] = Array.from(
					{ length: random() < 0.2 ? 3 : 2 },
					shape,
				) as [MultiPolygon, ...MultiPolygon[]];
				for (const operation of OPERATIONS)
					expect(
						outcome(() => clipping[operation](first, ...others)),
						`${operation} ${JSON.stringify([first, ...others])}`,
					).toEqual(
						outcome(() =>
							polygonClipping[operation](first, ...others),
						),
					);
			}
		},
	);

	it("clips on after a failure", () => {
		const square: MultiPolygon = [
			[
				[
					[0, 0],
					[2, 0],
					[2, 2],
					[0, 2],
				],
			],
		];
		for (let attempt = 0; attempt < 100; attempt += 1)
			expect(() =>
				clipping.union([[[["x", 0]]]] as unknown as MultiPolygon),
			).toThrow("Input geometry is not a valid Polygon or MultiPolygon");
		expect(clipping.intersection(square, square)).toEqual(
			polygonClipping.intersection(square, square),
		);
	});

	it("round-trips a packed geometry", () => {
		const shape = shapesFrom(randomFrom(9));
		const geometry = [...shape(), ...shape(), ...shape()];
		expect(
			clipping.unpackGeometry(clipping.packGeometry(geometry)),
		).toEqual(geometry);
	});
});

describe("trimTo", () => {
	const square = (x: number, y: number, size: number): Ring => [
		[x, y],
		[x + size, y],
		[x + size, y + size],
		[x, y + size],
	];
	const trim = (geometry: MultiPolygon, box: clipping.Box) => {
		const trimmed = clipping.trimTo(
			clipping.outlineOf(clipping.packGeometry(geometry)),
			box,
		);
		return trimmed && clipping.unpackGeometry(trimmed);
	};

	it("leaves a geometry inside the box alone", () => {
		expect(trim([[square(1, 1, 1)]], [0, 0, 3, 3])).toBeUndefined();
	});

	it("drops polygons that miss the box and cuts those that cross it", () => {
		const trimmed = trim(
			[[square(1, 1, 1)], [square(8, 8, 1)], [square(2, 2, 4)]],
			[0, 0, 3, 3],
		)!;
		expect(trimmed).toHaveLength(2);
		expect(trimmed[0]).toEqual([square(1, 1, 1)]);
		const longitudes = trimmed[1]![0]!.map(([x]) => x);
		expect(Math.min(...longitudes)).toBe(2);
		expect(Math.max(...longitudes)).toBeCloseTo(3.01);
	});

	it("drops a hole the box misses, and keeps one it cuts", () => {
		const trimmed = trim(
			[[square(0, 0, 9), square(1, 1, 4), square(7, 7, 1)]],
			[2, 2, 3, 3],
		)!;
		expect(trimmed).toHaveLength(1);
		expect(trimmed[0]).toHaveLength(2);
	});
});

it("clips shapes whose edges nearly all cross", () => {
	// 330 points become 1,600 squares, which is many splits but no runaway.
	const teeth = 40;
	const comb: Ring = [[0, -1]];
	for (let tooth = 0; tooth < teeth; tooth++)
		comb.push(
			[tooth + 0.2, -1],
			[tooth + 0.2, teeth + 1],
			[tooth + 0.7, teeth + 1],
			[tooth + 0.7, -1],
		);
	comb.push([teeth, -1], [teeth, -2], [0, -2], [0, -1]);
	const turned: Ring = comb.map(([x, y]) => [y, x]);
	const squares = clipping.intersection([comb], [turned]);
	expect(squares).toHaveLength(teeth * teeth);
	expect(squares).toEqual(polygonClipping.intersection([comb], [turned]));
});

it("stops a sweep that splits near-coincident edges without end", () => {
	// polygon-clipping fails on these too, after half a million segments.
	const triangle: Ring = [
		[-5.295160947504994, 54.285902986436106],
		[-5.176941742737284, 54.845136328528234],
		[-5.424285613663628, 54.30914284303279],
	];
	const almostTheSame: Ring = [
		[-5.2951609475049946, 54.285902986436106],
		[-5.220189160880978, 54.64055537035925],
		[-5.176941742737286, 54.845136328528234],
		[-5.416415904728015, 54.32619648057164],
		[-5.424285613663629, 54.30914284303279],
		[-5.3348169463147475, 54.2930402728505],
	];
	expect(() => clipping.intersection([triangle], [almostTheSame])).toThrow(
		"without end",
	);
});
