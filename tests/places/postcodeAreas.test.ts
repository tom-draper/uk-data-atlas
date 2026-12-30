import { describe, expect, it, vi } from "vitest";
import { postcodeAreas } from "@/lib/places/postcodeAreas";
import { parsePostcode, writtenPostcode } from "@/lib/places/postcodePages";

vi.mock("@/lib/places/postcodes", () => ({
	loadPostcodeDistricts: async () => ({
		districts: {
			M41: {
				areas: {
					localAuthority: [
						["E08000009", 900],
						["E08000006", 3],
					],
				},
			},
		},
	}),
	loadPostcodeSectors: async () => ({
		sectors: {
			"M41 5": { areas: { localAuthority: [["E08000009", 120]] } },
		},
	}),
}));
vi.mock("@/lib/places/postcodeUnit", () => ({
	lookupPostcodeUnit: (postcode: string) =>
		postcode === "M415AA"
			? { areas: { localAuthority: "E08000009", ward: "E05015259" } }
			: undefined,
}));

describe("parsePostcode", () => {
	it.each([
		["m41", "M41"],
		[" ls6 1 ", "LS6 1"],
		["sw1a1aa", "SW1A 1AA"],
	])("reads %j as %s", (typed, written) => {
		expect(writtenPostcode(parsePostcode(typed)!)).toBe(written);
	});

	it.each(["", "Leeds", "M", "M41 5A"])("leaves out %j", (typed) => {
		expect(parsePostcode(typed)).toBeUndefined();
	});
});

describe("postcodeAreas", () => {
	it("gives a full postcode's council and ward", async () => {
		expect(await postcodeAreas("m415aa")).toEqual({
			postcode: "M41 5AA",
			localAuthority: "E08000009",
			ward: "E05015259",
		});
	});

	it.each(["M41", "M41 5"])(
		"gives the main council of %s, which covers several wards",
		async (postcode) => {
			expect(await postcodeAreas(postcode)).toEqual({
				postcode,
				localAuthority: "E08000009",
			});
		},
	);

	it.each(["ZZ99", "M41 6AB", "Trafford"])(
		"finds nothing for %s",
		async (postcode) => {
			expect(await postcodeAreas(postcode)).toBeUndefined();
		},
	);
});
