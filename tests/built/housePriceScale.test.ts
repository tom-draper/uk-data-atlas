import { expect, it } from "vitest";
import { conversionManifest, convertedValues } from "@/lib/conversion/server";

const mean = { dataset: "house-price", measure: "mean", year: 2022 };

it("draws mean house prices by council from every sale in its wards", () => {
	const councils = convertedValues(mean, "localAuthority");

	expect(councils).toMatchObject({ period: "2022" });
	// Leeds.
	expect(councils).toHaveProperty(
		["records", "E08000035", "meanPrices", "2022"],
		expect.closeTo(268_696, -1),
	);
	// Oxford, where one ward had no sales.
	expect(councils).toHaveProperty(
		["records", "E07000178", "meanPrices", "2022"],
		expect.any(Number),
	);
});

it("keeps median house prices to the wards, as medians cannot be combined", () => {
	const manifest = conversionManifest({ ...mean, measure: "median" });

	expect(manifest?.notches).toContainEqual(
		expect.objectContaining({
			geography: "localAuthority",
			state: "unavailable",
		}),
	);
});
