import { expect, it } from "vitest";
import { mapPadding } from "@/lib/map/mapPadding";

it("leaves room for the chart panel on a wide screen", () => {
	const { left, right } = mapPadding({
		clientWidth: 1440,
		clientHeight: 900,
	});
	expect(right).toBeGreaterThan(left);
});

it("leaves room above and below on a phone", () => {
	const { left, right, top, bottom } = mapPadding({
		clientWidth: 390,
		clientHeight: 844,
	});
	expect(left).toBe(right);
	expect(Math.min(top, bottom)).toBeGreaterThan(left);
});

it.each([
	[1440, 900],
	[768, 400],
	[390, 844],
	[320, 300],
])("always leaves some of a %i by %i map", (clientWidth, clientHeight) => {
	const { left, right, top, bottom } = mapPadding({
		clientWidth,
		clientHeight,
	});
	expect(clientWidth - left - right).toBeGreaterThan(clientWidth * 0.39);
	expect(clientHeight - top - bottom).toBeGreaterThan(clientHeight * 0.39);
});
