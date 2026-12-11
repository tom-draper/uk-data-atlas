import { describe, expect, it } from "vitest";
import type { Diagnosis, RowResult } from "@/lib/fix/diagnose";
import { seriesTable } from "@/lib/fix/series";
import { readTable } from "@/lib/fix/table";

const table = readTable(
	[
		"code,year,people",
		"E07000150,2020,100",
		"E07000151,2020,50",
		"E07000152,2020,[c]",
		"E06000061,2021,160",
		"E07000150,2020,7",
		"E09000001,2020,10",
		"E09000001,2021,11",
		"E99999999,2021,5",
	].join("\n"),
);

const NORTH = { code: "E06000061", name: "North Northamptonshire" };
const WEST = { code: "E06000062", name: "West Northamptonshire" };
const area = (code: string, name: string) =>
	({ code, name }) as RowResult["area"];

const results: RowResult[] = [
	{
		row: 0,
		value: "E07000150",
		status: "valid",
		area: area("E07000150", "Corby"),
		latestStatus: "superseded",
		successors: [NORTH],
	},
	{
		row: 1,
		value: "E07000151",
		status: "valid",
		area: area("E07000151", "Daventry"),
		latestStatus: "superseded",
		successors: [NORTH, WEST],
	},
	{
		row: 2,
		value: "E07000152",
		status: "valid",
		area: area("E07000152", "East Northamptonshire"),
		latestStatus: "superseded",
		successors: [NORTH],
	},
	{
		row: 3,
		value: "E06000061",
		status: "not-yet-current",
		latestStatus: "valid",
		latestArea: area(NORTH.code, NORTH.name),
	},
	{
		row: 4,
		value: "E07000150",
		status: "valid",
		area: area("E07000150", "Corby"),
		latestStatus: "superseded",
		duplicateOf: 0,
	},
	{
		row: 5,
		value: "E09000001",
		status: "valid",
		area: area("E09000001", "City of London"),
	},
	{
		row: 6,
		value: "E09000001",
		status: "valid",
		area: area("E09000001", "City of London"),
		duplicateOf: 5,
	},
	{ row: 7, value: "E99999999", status: "unknown" },
];

const diagnosis = {
	kind: "code",
	latest: { geography: "localAuthority", boundaryRelease: "2021-12-uk-bgc" },
	latestLabel: "Local authorities, December 2021",
	results,
	sourceLines: table.sourceLines,
} as unknown as Diagnosis;

describe("seriesTable", () => {
	const series = seriesTable(table, diagnosis, 1, [2]);

	it("puts each year on the latest release, adding up merged codes", () => {
		expect(series.headers).toEqual([
			"year",
			"local_authority_code",
			"local_authority_name",
			"people",
			"from_codes",
			"coverage",
		]);
		expect(series.rows).toEqual([
			[
				"2020",
				"E06000061",
				"North Northamptonshire",
				"100",
				"E07000150 + E07000152",
				"partial",
			],
			[
				"2020",
				"E09000001",
				"City of London",
				"10",
				"E09000001",
				"complete",
			],
			[
				"2021",
				"E06000061",
				"North Northamptonshire",
				"160",
				"E06000061",
				"complete",
			],
			[
				"2021",
				"E09000001",
				"City of London",
				"11",
				"E09000001",
				"complete",
			],
		]);
		expect(series.moved).toBe(2);
		expect(series.partial).toBe(1);
	});

	it("leaves out splits, repeats within a year and unmatched codes", () => {
		expect(series.leftOut.map((item) => [item.line, item.reason])).toEqual([
			[
				3,
				"split into E06000061, E06000062, which needs weights to share out",
			],
			[6, "same area as line 2 in 2020"],
			[9, "area not matched"],
		]);
	});
});
