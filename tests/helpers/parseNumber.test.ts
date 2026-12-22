import {
	parseNum,
	parseNumInt,
	parsePct,
	parseNullableInt,
} from "@uk-data-atlas/datasets";

describe("parseNum", () => {
	it("parses integers", () => {
		expect(parseNum("42")).toBe(42);
	});
	it("parses floats", () => {
		expect(parseNum("3.14")).toBeCloseTo(3.14);
	});
	it("strips commas", () => {
		expect(parseNum("1,000,000")).toBe(1_000_000);
	});
	it("trims whitespace", () => {
		expect(parseNum("  99  ")).toBe(99);
	});
	it("reads a published zero", () => {
		expect(parseNum("0")).toBe(0);
	});
	it.each(["", "   ", "abc", "NA", "12abc", null, undefined])(
		"throws on %j rather than reading it as 0",
		(cell) => {
			expect(() => parseNum(cell)).toThrow("Expected a number");
		},
	);
});

describe("parseNumInt", () => {
	it("truncates floats to integers", () => {
		expect(parseNumInt("3.99")).toBe(3);
	});
	it("strips commas", () => {
		expect(parseNumInt("10,000")).toBe(10_000);
	});
	it("throws on empty/invalid", () => {
		expect(() => parseNumInt("")).toThrow("Expected a number");
		expect(() => parseNumInt("xyz")).toThrow("Expected a number");
	});
});

describe("parsePct", () => {
	it("strips percent sign", () => {
		expect(parsePct("45%")).toBe(45);
		expect(parsePct("100%")).toBe(100);
	});
	it("parses without percent sign", () => {
		expect(parsePct("52.3")).toBeCloseTo(52.3);
	});
	it("throws on empty/invalid", () => {
		expect(() => parsePct("")).toThrow("Expected a number");
		expect(() => parsePct("%")).toThrow("Expected a number");
	});
});

describe("parseNullableInt", () => {
	it("parses valid integers", () => {
		expect(parseNullableInt("500")).toBe(500);
		expect(parseNullableInt("1,234")).toBe(1234);
	});
	it("returns null for empty string", () => {
		expect(parseNullableInt("")).toBeNull();
	});
	it("returns null for null/undefined", () => {
		expect(parseNullableInt(null)).toBeNull();
		expect(parseNullableInt(undefined)).toBeNull();
	});
	it("returns null for non-numeric", () => {
		expect(parseNullableInt("n/a")).toBeNull();
	});
	it("truncates floats", () => {
		expect(parseNullableInt("9.9")).toBe(9);
	});
});
