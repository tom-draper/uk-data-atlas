import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { declaredEditionOptions } from "@/lib/datasets/declared";
import { mapOptionsFor, mapOptionsKey } from "@/lib/map/editionOptions";
import type { EditionMapOptionsKey } from "@/lib/types/mapOptions";

const income = {
	...DEFAULT_MAP_OPTIONS.imd,
	measure: "incomeScore",
};

describe("options of an earlier edition", () => {
	it("keeps the listed editions in step with the declarations", () => {
		const listed: EditionMapOptionsKey[] = ["imd-2015"];
		expect(Object.keys(declaredEditionOptions())).toEqual(listed);
		expect(DEFAULT_MAP_OPTIONS["imd-2015"]).toEqual(
			DEFAULT_MAP_OPTIONS.imd,
		);
	});

	it("stores only an earlier edition under a key of its own", () => {
		expect(mapOptionsKey("imd", 2015)).toBe("imd-2015");
		expect(mapOptionsKey("imd", 2025)).toBe("imd");
		expect(mapOptionsKey("income", 2015)).toBe("income");
	});

	it("leaves the latest edition alone when a 2015 measure is chosen", () => {
		const options = { ...DEFAULT_MAP_OPTIONS, "imd-2015": income };
		expect(mapOptionsFor(options, "imd", 2015).imd).toBe(income);
		expect(mapOptionsFor(options, "imd", 2025).imd).toBe(
			DEFAULT_MAP_OPTIONS.imd,
		);
	});

	it("leaves 2015 alone when a latest edition measure is chosen", () => {
		const options = { ...DEFAULT_MAP_OPTIONS, imd: income };
		expect(mapOptionsFor(options, "imd", 2015).imd).toBe(
			DEFAULT_MAP_OPTIONS["imd-2015"],
		);
		expect(mapOptionsFor(options, "imd", 2025)).toBe(options);
	});
});
