import { describe, expect, it } from "vitest";
import { summariseAreas } from "@/lib/fix/locate";
import {
	gridRefKey,
	placePoints,
	readPoint,
	type PointLookup,
} from "@/lib/fix/points";

const lngLat = { mode: "lngLat", x: 0, y: 1 } as const;
const en = { mode: "eastingNorthing", x: 0, y: 1 } as const;

describe("readPoint", () => {
	it("reads plain decimals as the API takes them", () => {
		expect(readPoint([" -0.1276", "+51.5072"], lngLat)).toEqual({
			kind: "point",
			key: "-0.1276,51.5072",
		});
		expect(readPoint(["530000", "180000.5"], en)).toEqual({
			kind: "point",
			key: "530000,180000.5",
		});
	});

	it("flags latitude and longitude the wrong way round", () => {
		expect(readPoint(["51.5", "-0.12"], lngLat)).toEqual({
			kind: "swapped",
		});
		expect(readPoint(["180000", "530000"], en)).toEqual({
			kind: "point",
			key: "180000,530000",
		});
		expect(readPoint(["900000", "180000"], en)).toEqual({
			kind: "swapped",
		});
	});

	it("turns away what the API would refuse", () => {
		expect(readPoint(["1e5", "51"], lngLat).kind).toBe("invalid");
		expect(readPoint(["-200", "95"], lngLat).kind).toBe("invalid");
		expect(readPoint(["-5", "100"], en).kind).toBe("invalid");
		expect(readPoint(["0", ""], lngLat).kind).toBe("invalid");
		expect(readPoint(["", " "], lngLat).kind).toBe("blank");
	});

	it("reads grid references in one column", () => {
		const grid = { mode: "gridRef", x: 0 } as const;
		expect(readPoint(["tq 300 800"], grid)).toEqual({
			kind: "point",
			key: "TQ300800",
		});
		expect(readPoint(["TQ123"], grid).kind).toBe("invalid");
		expect(gridRefKey("HP")).toBeNull();
	});
});

describe("placePoints", () => {
	it("places rows by what the lookup found for their point", () => {
		const table = {
			rows: [
				["-0.1276", "51.5072"],
				["2.35", "48.85"],
				["51.5", "-0.12"],
				["x", "y"],
				["", ""],
			],
		};
		const lookup: PointLookup = {
			columns: lngLat,
			entries: new Map([
				[
					"-0.1276,51.5072",
					{
						index: 0,
						point: { lng: -0.1276, lat: 51.5072 },
						country: { code: "GB-ENG" },
						results: [
							{
								geography: "localAuthority",
								status: "matched",
								matches: [
									{
										id: "localAuthority/2026-05-uk-bgc/E09000033",
										code: "E09000033",
										name: "Westminster",
										nearBoundary: false,
									},
								],
							},
						],
					},
				],
				[
					"2.35,48.85",
					{
						index: 1,
						point: { lng: 2.35, lat: 48.85 },
						country: { code: null },
						results: [],
					},
				],
			]),
		};
		const placed = placePoints(table, lookup);
		expect(placed.map((row) => row.status)).toEqual([
			"found",
			"outside the UK",
			"swapped",
			"not coordinates",
			"no coordinates",
		]);
		const summary = summariseAreas(placed, ["localAuthority"]);
		expect(summary.placed).toBe(1);
		expect(summary.geographies[0].matched).toBe(1);
	});
});
