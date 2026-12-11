import { describe, expect, it } from "vitest";
import type { Diagnosis, RowResult } from "@/lib/fix/diagnose";
import { joinInput, withColumns } from "@/lib/fix/geojson";
import { readTable } from "@/lib/fix/table";
import type { JoinedCollection } from "@/lib/fix/types";

const table = readTable(
	[
		"area,name,people",
		"E09000001,City,10",
		"E09000001,City,11",
		"x,,[c]",
		"E09000002,Barking,[c]",
	].join("\n"),
);
const area = (code: string, name: string) =>
	({ code, name }) as RowResult["area"];
const diagnosis = {
	results: [
		{
			row: 0,
			value: "E09000001",
			status: "valid",
			area: area("E09000001", "City of London"),
		},
		{
			row: 1,
			value: "E09000001",
			status: "valid",
			area: area("E09000001", "City of London"),
			duplicateOf: 0,
		},
		{ row: 2, value: "x", status: "malformed-code" },
		{
			row: 3,
			value: "E09000002",
			status: "valid",
			area: area("E09000002", "Barking and Dagenham"),
		},
	],
} as unknown as Diagnosis;

describe("joinInput", () => {
	it("sends each matched area once, valued by its row", () => {
		expect(joinInput(diagnosis)).toEqual({
			rows: [
				{ code: "E09000001", value: 0 },
				{ code: "E09000002", value: 3 },
			],
			repeats: 1,
		});
	});
});

describe("withColumns", () => {
	it("puts the row's columns on each feature, numbers as numbers", () => {
		const joined: JoinedCollection = {
			type: "FeatureCollection",
			attribution: "ONS",
			features: [
				{
					type: "Feature",
					id: 7,
					properties: {
						code: "E09000002",
						name: "Barking and Dagenham",
						value: 3,
					},
					geometry: null,
				},
			],
		};
		const out = withColumns(joined, table, [2]);
		expect(out.attribution).toBe("ONS");
		expect(out.features[0].id).toBe(7);
		expect(out.features[0].properties).toEqual({
			code: "E09000002",
			name: "Barking and Dagenham",
			area: "E09000002",
			name_2: "Barking",
			people: null,
		});
	});
});
