import { describe, expect, it } from "vitest";
import type { GeoJsonGeometry } from "../src/index";
import { pointContainment } from "../src/index";

const randomFrom = (seed: number) => () =>
	(seed = (seed * 48271) % 2147483647) / 2147483647;

/** A ragged outline about a centre, with `count` vertices. */
const outline = (random: () => number, count: number, size: number) => {
	const ring = Array.from({ length: count }, (_, index) => {
		const angle = (index / count) * 2 * Math.PI;
		const radius = size * (0.5 + 0.5 * random());
		return [
			-2 + radius * Math.cos(angle),
			54 + radius * Math.sin(angle),
		] as [number, number];
	});
	return [...ring, ring[0]!];
};

describe("pointContainment", () => {
	it.each([
		["a small, detailed outline", 2000, 0.001],
		["a large, detailed outline", 5000, 1],
		["a large, plain outline", 5, 1],
	])("gives the same answer however %s is banded", (_, count, size) => {
		const random = randomFrom(count);
		const ring = outline(random, count, size);
		const hole = outline(random, count, size / 4);
		const geometry: GeoJsonGeometry = {
			type: "Polygon",
			coordinates: [ring, hole],
		};
		const unbanded = pointContainment(geometry, null);
		const fitted = pointContainment(geometry, "fitted");
		const points = [
			...ring,
			...ring.slice(1).map((point, index): [number, number] => {
				const start = ring[index]!;
				return [(start[0] + point[0]) / 2, (start[1] + point[1]) / 2];
			}),
			...Array.from({ length: 2000 }, (): [number, number] => [
				-2 + size * (2.2 * random() - 1.1),
				54 + size * (2.2 * random() - 1.1),
			]),
		];
		const seen = new Set<string>();
		for (const point of points) {
			const expected = unbanded(point);
			seen.add(expected);
			expect(fitted(point)).toBe(expected);
		}
		expect([...seen].sort()).toEqual(["boundary", "interior", "outside"]);
	});
});
