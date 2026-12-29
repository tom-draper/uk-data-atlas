import { describe, expect, it } from "vitest";
import {
	groupOf,
	namesIn,
	sampleCell,
	searchTables,
} from "@/lib/download/schema";

describe("groupOf", () => {
	it("files a table by what it is about", () => {
		expect(groupOf("observation", "core")).toBe("Statistics");
		expect(groupOf("area", "core")).toBe("Areas and boundaries");
		expect(groupOf("v_crosswalk_edge", "core")).toBe("Crosswalks");
		expect(groupOf("postcode", "core")).toBe("Postcodes");
		expect(groupOf("candidacy", "core")).toBe("Elections");
		expect(groupOf("v_series_terms", "core")).toBe("Sources and licences");
		expect(groupOf("schema_table", "core")).toBe("Built-in documentation");
	});

	it("keeps reference tables apart whatever they are about", () => {
		expect(groupOf("postcode", "reference")).toBe("Supporting detail");
	});
});

describe("sampleCell", () => {
	it("keeps numbers and nulls, measures blobs and cuts long text", () => {
		expect(sampleCell(1.5)).toBe(1.5);
		expect(sampleCell(null)).toBeNull();
		expect(sampleCell(BigInt(12))).toBe("12");
		expect(sampleCell(new Uint8Array(1200))).toBe("(1,200 bytes)");
		expect(sampleCell("short")).toBe("short");
		const cut = sampleCell("x".repeat(200));
		expect(cut).toHaveLength(90);
		expect(cut).toMatch(/…$/);
	});
});

describe("namesIn", () => {
	it("lists the tables a view reads once each, without itself", () => {
		const names = new Set(["area", "observation", "v_one", "period"]);
		expect(
			namesIn(
				"CREATE VIEW v_one AS SELECT o.period_id FROM observation o JOIN area a JOIN area b",
				names,
				"v_one",
			),
		).toEqual(["area", "observation"]);
	});
});

describe("searchTables", () => {
	const columns: Record<string, string[]> = {
		area: ["code", "name"],
		postcode: ["postcode", "area_id"],
		licence: ["name"],
	};
	const tables = Object.keys(columns).map((name) => ({ name }));
	const search = (query: string) =>
		searchTables(tables, query, ({ name }) => columns[name]).map(
			({ name }) => name,
		);

	it("puts a matching table before one with a matching column", () => {
		expect(search("area")).toEqual(["area", "postcode"]);
	});

	it("reads spaces and underscores alike", () => {
		expect(search("Area ID")).toEqual(["postcode"]);
	});

	it("lists everything for an empty query and nothing for no match", () => {
		expect(search("  ")).toEqual(["area", "postcode", "licence"]);
		expect(search("zzz")).toEqual([]);
	});
});
