import { describe, expect, it } from "vitest";
import { CONSTITUENCY_ESTIMATE_NOTE } from "@/components/charts/ConstituencyEstimateIndicator";
import { estimateLabel } from "@/components/charts/estimateLabel";
import { LOCAL_AUTHORITY_ESTIMATE_NOTE } from "@/components/charts/LocalAuthorityEstimateIndicator";
import type { SelectedArea } from "@/lib/types";

const ward = (ladName?: string) =>
	({
		type: "ward",
		code: "E05000001",
		name: "Flixton",
		data: ladName ? { ladName } : null,
	}) as unknown as SelectedArea;

describe("estimateLabel", () => {
	it("names the council a ward's figure comes from", () => {
		expect(
			estimateLabel(LOCAL_AUTHORITY_ESTIMATE_NOTE, ward("Trafford")),
		).toBe("Trafford figure");
		expect(estimateLabel(LOCAL_AUTHORITY_ESTIMATE_NOTE, ward())).toBe(
			"Council figure",
		);
	});

	it("says when the figure is the constituency's", () => {
		expect(
			estimateLabel(CONSTITUENCY_ESTIMATE_NOTE, ward("Trafford")),
		).toBe("Constituency figure");
	});
});
