import { describe, expect, it } from "vitest";
import { areaTable, summariseAreas } from "@/lib/fix/locate";
import {
	placePostcodes,
	postcodeKey,
	type PostcodeLookup,
} from "@/lib/fix/postcodes";

const lookup: PostcodeLookup = {
	geographies: ["localAuthority"],
	releases: [
		{ geography: "localAuthority", boundaryRelease: "2026-05-uk-bgc" },
	],
	source: null,
	entries: new Map([
		[
			"SW1A1AA",
			{
				index: 0,
				input: "SW1A1AA",
				status: "placed",
				postcode: {
					postcode: "SW1A 1AA",
					status: "live",
					country: "E92000001",
				},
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
		["XX99XX", { index: 1, input: "XX99XX", status: "not-found" }],
		["BT11AA", { index: 2, input: "BT11AA", status: "not-served" }],
	]),
};

const table = {
	headers: ["postcode", "count"],
	rows: [
		["sw1a 1aa", "1"],
		["XX9 9XX", "2"],
		["BT1 1AA", "3"],
		["nope", "4"],
		["", "5"],
	],
};

describe("postcodeKey", () => {
	it("reads postcodes however they are typed", () => {
		expect(postcodeKey(" sw1a1aa ")).toBe("SW1A1AA");
		expect(postcodeKey("M1 1AE")).toBe("M11AE");
	});

	it("turns away districts, sectors and other text", () => {
		expect(postcodeKey("M1")).toBeNull();
		expect(postcodeKey("M1 1")).toBeNull();
		expect(postcodeKey("Westminster")).toBeNull();
	});
});

describe("areaTable", () => {
	it("adds code, name and status columns to every row", () => {
		const out = areaTable(
			table,
			placePostcodes(table, 0, lookup),
			lookup.geographies,
			{ names: true, status: true, statusHeader: "postcode_status" },
		);
		expect(out.headers).toEqual([
			"postcode",
			"count",
			"local_authority_code",
			"local_authority_name",
			"postcode_status",
		]);
		expect(out.codeColumns).toEqual({ localAuthority: 2 });
		expect(out.rows.map((row) => row.slice(2))).toEqual([
			["E09000033", "Westminster", "found"],
			["", "", "not found"],
			["", "", "Northern Ireland, not available"],
			["", "", "not a postcode"],
			["", "", "no postcode"],
		]);
	});
});

describe("summariseAreas", () => {
	it("counts rows by what happened to their postcode", () => {
		const summary = summariseAreas(
			placePostcodes(table, 0, lookup),
			lookup.geographies,
		);
		expect(summary).toMatchObject({ rows: 5, placed: 1 });
		expect(summary.outcomes.map((entry) => entry.rows)).toEqual([
			1, 1, 1, 1, 1,
		]);
		expect(summary.outcomes[0].outcome.text).toBe(
			"with a postcode we found",
		);
		expect(summary.geographies[0]).toEqual({
			geography: "localAuthority",
			matched: 1,
			problems: {},
		});
	});
});
