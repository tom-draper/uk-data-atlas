import { describe, expect, it } from "vitest";
import { gazetteer } from "@/lib/data/gazetteer/static";

describe("the box a place's map opens on", () => {
	it("holds the whole of a city's council, not just its centre", () => {
		const [west, south, east, north] = gazetteer.extentOf("Leeds")!;
		const council = gazetteer.bboxOf("E08000035")!;
		expect(west).toBeLessThanOrEqual(council[0]);
		expect(south).toBeLessThanOrEqual(council[1]);
		expect(east).toBeGreaterThanOrEqual(council[2]);
		expect(north).toBeGreaterThanOrEqual(council[3]);
	});

	it("keeps a country's own box, which lists no councils", () => {
		expect(gazetteer.extentOf("England")).toEqual(
			gazetteer.boundsOf("England"),
		);
	});

	it("has none for a place it does not know", () => {
		expect(gazetteer.extentOf("Atlantis")).toBeUndefined();
	});
});
