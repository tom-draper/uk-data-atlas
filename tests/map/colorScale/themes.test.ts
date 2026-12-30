import { getThemeColor, getColor } from "@/lib/map/colorScale/themes";

describe("getThemeColor", () => {
	it("at 0 returns the first stop of viridis", () => {
		// #440154 → rgb(68, 1, 84)
		expect(getThemeColor(0)).toBe("rgb(68, 1, 84)");
	});

	it("at 1 returns the last stop of viridis", () => {
		// #fde724 → rgb(253, 231, 36)
		expect(getThemeColor(1)).toBe("rgb(253, 231, 36)");
	});

	it("at 0 returns the first stop of redblue", () => {
		// #aa3939 → rgb(170, 57, 57)
		expect(getThemeColor(0, "redblue")).toBe("rgb(170, 57, 57)");
	});

	it("at 1 returns the last stop of redblue", () => {
		// #366a96 → rgb(54, 106, 150)
		expect(getThemeColor(1, "redblue")).toBe("rgb(54, 106, 150)");
	});

	it("is neutral at the middle of redblue", () => {
		// #f7f7f7 → rgb(247, 247, 247)
		expect(getThemeColor(0.5, "redblue")).toBe("rgb(247, 247, 247)");
	});

	it("interpolates between stops", () => {
		// ryg has 3 stops, so 0.25 is halfway between the first two
		expect(getThemeColor(0.25, "ryg")).toBe("rgb(235, 136, 89)");
	});

	it("falls back to viridis for an unknown theme id", () => {
		expect(getThemeColor(0, "nonexistent")).toBe(
			getThemeColor(0, "viridis"),
		);
	});
});

describe("getColor", () => {
	it("is the inverse of getThemeColor — getColor(0) === getThemeColor(1)", () => {
		expect(getColor(0)).toBe(getThemeColor(1));
	});

	it("getColor(1) === getThemeColor(0)", () => {
		expect(getColor(1)).toBe(getThemeColor(0));
	});
});
