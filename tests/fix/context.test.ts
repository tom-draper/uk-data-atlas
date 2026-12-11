import { describe, expect, it } from "vitest";
import {
	contextChoices,
	contextColumn,
	contextHeader,
	contextQuery,
	withContext,
} from "@/lib/fix/context";
import type { Diagnosis, RowResult } from "@/lib/fix/diagnose";
import { readTable } from "@/lib/fix/table";
import type { Measure, ReleaseRef } from "@/lib/fix/types";

const release: ReleaseRef = {
	geography: "localAuthority",
	boundaryRelease: "2023-05",
};

const all: Measure[] = [
	{
		id: "population",
		label: "Population",
		series: [
			{
				dimensions: {},
				label: "Population",
				sources: [
					{
						periods: ["2021", "2022"],
						sourceGeography: {
							type: "localAuthority",
							codeYear: 2021,
						},
					},
					{
						periods: ["2022", "2024"],
						sourceGeography: {
							type: "localAuthority",
							codeYear: 2023,
						},
					},
					{
						periods: ["2024"],
						sourceGeography: { type: "ward", codeYear: 2024 },
					},
				],
			},
		],
	},
	{
		id: "votes",
		label: "Party votes",
		series: [
			{
				dimensions: { party: "lab" },
				label: "Votes for Labour",
				sources: [
					{
						periods: ["2024"],
						sourceGeography: {
							type: "constituency",
							codeYear: 2024,
						},
					},
				],
			},
		],
	},
];

describe("contextChoices", () => {
	it("keeps series at the geography, nearest code year first", () => {
		const choices = contextChoices(all, release);
		expect(choices).toHaveLength(1);
		expect(choices[0].periods).toEqual([
			{ period: "2024", codeYear: 2023 },
			{ period: "2022", codeYear: 2023 },
			{ period: "2021", codeYear: 2021 },
		]);
		expect(contextQuery(choices[0], "2022", release)).toEqual({
			geography: "localAuthority",
			codeYear: "2023",
			period: "2022",
		});
	});

	it("names a breakdown's column by its members", () => {
		const [labour] = contextChoices(all, {
			geography: "constituency",
			boundaryRelease: "2024-07",
		});
		expect(labour.key).toBe("votes&party=lab");
		expect(contextHeader(labour, "2024")).toBe("votes_lab_2024");
		expect(
			contextQuery(labour, "2024", {
				geography: "constituency",
				boundaryRelease: "2024-07",
			}),
		).toMatchObject({ party: "lab" });
	});
});

describe("contextColumn", () => {
	const table = readTable(
		[
			"area,people",
			"E06000001,10",
			"E06000002,",
			"nope,3",
			"E06000001,4",
		].join("\n"),
	);
	const area = (code: string) => ({ code, name: code }) as RowResult["area"];
	const diagnosis = {
		results: [
			{
				row: 0,
				value: "E06000001",
				status: "valid",
				area: area("E06000001"),
			},
			{
				row: 1,
				value: "E06000002",
				status: "valid",
				area: area("E06000002"),
			},
			{ row: 2, value: "nope", status: "invalid" },
			{
				row: 3,
				value: "E06000001",
				status: "valid",
				area: area("E06000001"),
			},
		],
	} as unknown as Diagnosis;

	it("fills matched rows and counts codes with no value", () => {
		const column = contextColumn(
			table,
			diagnosis,
			[
				{ areaCode: "E06000001", value: 92000 },
				{ areaCode: "E06000003", value: 1 },
			],
			"population_2024",
			"2023",
		);
		expect(column.cells).toEqual(["92000", "", "", "92000"]);
		expect(column.found).toBe(2);
		expect(column.missing).toBe(1);
	});

	it("puts the columns after the file's own", () => {
		const column = contextColumn(
			table,
			diagnosis,
			[{ areaCode: "E06000001", value: 1 }],
			"people",
			"2023",
		);
		const out = withContext(table, [column]);
		expect(out.headers).toEqual(["area", "people", "people_2"]);
		expect(out.rows[0]).toEqual(["E06000001", "10", "1"]);
	});
});
