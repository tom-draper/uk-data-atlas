import { expect, it } from "vitest";
import { convertedValues } from "@/lib/conversion/server";

it("sums Kent's 2025 electoral divisions at the County scale", () => {
	const request = {
		dataset: "local-election",
		measure: "results",
		year: 2025,
	};
	const county = convertedValues(request, "countyAndUnitaryAuthority");
	const localAuthority = convertedValues(request, "localAuthority");

	expect(county).toMatchObject({
		period: "2025-05-01",
		records: { E10000016: { totalVotes: 398_832 } },
	});
	expect(localAuthority).not.toHaveProperty(["records", "E10000016"]);
});
