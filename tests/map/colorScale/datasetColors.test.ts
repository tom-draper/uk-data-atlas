import {
	getColorForBrexitLeave,
	getColorForGenderRatio,
	getGenderColorExpression,
	getSequentialColorExpression,
	getSequentialColorForValue,
} from "@/lib/map/colorScale/datasetColors";
import { getThemeColor, themes } from "@/lib/map/colorScale/themes";

const brexitOpts = { colorRange: { min: 0, max: 100 } };
const genderOpts = { colorRange: { min: -1, max: 1 } };

const parseRgb = (s: string) =>
	s.match(/\d+/g)!.map(Number) as [number, number, number];

describe("getColorForBrexitLeave", () => {
	it("runs from the red-blue theme's blue for Remain to its red for Leave", () => {
		expect(getColorForBrexitLeave(0, brexitOpts)).toBe(
			getThemeColor(1, "redblue"),
		);
		expect(getColorForBrexitLeave(100, brexitOpts)).toBe(
			getThemeColor(0, "redblue"),
		);
	});

	it("places the shades evenly on each side of an even vote", () => {
		expect(getColorForBrexitLeave(25, brexitOpts)).toBe(
			getThemeColor(0.75, "redblue"),
		);
		expect(getColorForBrexitLeave(75, brexitOpts)).toBe(
			getThemeColor(0.25, "redblue"),
		);
	});

	it("keeps an even vote neutral when the range is lopsided", () => {
		for (const colorRange of [
			{ min: 0, max: 100 },
			{ min: 40, max: 90 },
		])
			expect(getColorForBrexitLeave(50, { colorRange })).toBe(
				getThemeColor(0.5, "redblue"),
			);
	});
});

describe("getColorForGenderRatio", () => {
	it("at ratio -1 (all female) returns the female colour (255, 105, 180)", () => {
		expect(getColorForGenderRatio(-1, genderOpts)).toBe(
			"rgba(255, 105, 180, 0.8)",
		);
	});

	it("at ratio 0 returns neutral (240, 240, 240)", () => {
		expect(getColorForGenderRatio(0, genderOpts)).toBe(
			"rgba(240, 240, 240, 0.8)",
		);
	});

	it("at ratio 1 (all male) returns the male colour (70, 130, 180)", () => {
		expect(getColorForGenderRatio(1, genderOpts)).toBe(
			"rgba(70, 130, 180, 0.8)",
		);
	});

	it("at ratio -0.5 is halfway between female and neutral", () => {
		// lerp at t=0.5: r=Math.round(247.5)=248, g=Math.round(172.5)=173, b=210
		expect(getColorForGenderRatio(-0.5, genderOpts)).toBe(
			"rgba(248, 173, 210, 0.8)",
		);
	});

	it("returns an rgba() string with alpha 0.8", () => {
		expect(getColorForGenderRatio(0.5, genderOpts)).toMatch(
			/^rgba\(\d+, \d+, \d+, 0\.8\)$/,
		);
	});
});

describe("getSequentialColorExpression", () => {
	it("maps missing values to the neutral colour and reverses inverted themes", () => {
		const viridis = themes.find((theme) => theme.id === "viridis")!;
		const expression = getSequentialColorExpression(
			{ min: 10, max: 20 },
			"viridis",
		);
		const interpolate = expression[3] as unknown[];

		expect(expression.slice(0, 3)).toEqual([
			"case",
			["==", ["get", "value"], null],
			"#cccccc",
		]);
		expect(interpolate.slice(0, 5)).toEqual([
			"interpolate",
			["linear"],
			["get", "value"],
			10,
			viridis.colors.at(-1),
		]);
		expect(interpolate.slice(-2)).toEqual([20, viridis.colors[0]]);
	});

	it("uses a stable midpoint colour for a zero-width range", () => {
		expect(
			getSequentialColorExpression({ min: 5, max: 5 }, "viridis"),
		).toEqual([
			"case",
			["==", ["get", "value"], null],
			"#cccccc",
			expect.stringMatching(/^rgb\(/),
		]);
	});
});

describe("getSequentialColorForValue", () => {
	it("matches the heatmap endpoints for an inverted theme", () => {
		const viridis = themes.find((theme) => theme.id === "viridis")!;

		expect(
			getSequentialColorForValue(10, { min: 10, max: 20 }, "viridis"),
		).toBe(
			`rgb(${parseInt(viridis.colors.at(-1)!.slice(1, 3), 16)}, ${parseInt(viridis.colors.at(-1)!.slice(3, 5), 16)}, ${parseInt(viridis.colors.at(-1)!.slice(5, 7), 16)})`,
		);
		expect(
			getSequentialColorForValue(20, { min: 10, max: 20 }, "viridis"),
		).toBe(
			`rgb(${parseInt(viridis.colors[0].slice(1, 3), 16)}, ${parseInt(viridis.colors[0].slice(3, 5), 16)}, ${parseInt(viridis.colors[0].slice(5, 7), 16)})`,
		);
	});
});

describe("getGenderColorExpression", () => {
	it("keeps the existing diverging female, neutral and male scale", () => {
		expect(getGenderColorExpression({ min: -1, max: 1 })).toEqual([
			"case",
			["==", ["get", "value"], null],
			"#cccccc",
			["<", ["get", "value"], 0],
			[
				"interpolate",
				["linear"],
				["get", "value"],
				-1,
				"rgba(255, 105, 180, 0.8)",
				0,
				"rgba(240, 240, 240, 0.8)",
			],
			[
				"interpolate",
				["linear"],
				["get", "value"],
				0,
				"rgba(240, 240, 240, 0.8)",
				1,
				"rgba(70, 130, 180, 0.8)",
			],
		]);
	});
});
