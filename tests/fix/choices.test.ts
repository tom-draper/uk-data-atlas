import { describe, expect, it } from "vitest";
import {
	ambiguousNames,
	applyChoices,
	nameKey,
	parentLabel,
} from "@/lib/fix/choices";
import { diagnose, type DiagnoseInput } from "@/lib/fix/diagnose";
import type { ExactValidation, ValidatedValue } from "@/lib/fix/types";
import { releases } from "./sample";

const OLD = { geography: "ward", boundaryRelease: "2024-12-uk-bgc" };
const NEW = { geography: "ward", boundaryRelease: "2025-05-uk-bgc" };

const abbeyA = { id: "1", code: "E05000001", name: "Abbey" };
const abbeyB = { id: "2", code: "E05000002", name: "Abbey" };
const castle = { id: "3", code: "E05000003", name: "Castle" };

const ambiguous = (
	index: number,
	value: string,
	candidates = [abbeyA, abbeyB],
): ValidatedValue => ({
	index,
	value,
	kind: "name",
	status: "ambiguous",
	candidates,
});

function input(latestValues?: ValidatedValue[]): DiagnoseInput {
	const values: ValidatedValue[] = [
		ambiguous(0, "Abbey"),
		{
			index: 1,
			value: "Castle",
			kind: "name",
			status: "matched",
			area: castle,
		},
		ambiguous(2, "abbey "),
	];
	const latest: ExactValidation | null = latestValues
		? {
				...NEW,
				summary: {
					valueCount: 3,
					byStatus: {},
					duplicateCount: 0,
					normalisedCount: 0,
					joinable: false,
				},
				values: latestValues,
			}
		: null;
	return {
		column: "ward",
		kind: "name",
		rowOf: [0, 1, 2],
		emptyRows: [],
		sourceLines: [2, 3, 4],
		sentValues: values.map((value) => value.value),
		primary: {
			release: OLD,
			inferred: false,
			tiedWith: [],
			summary: null,
			values,
		},
		latest,
		latestRelease: latest ? NEW : OLD,
		successors: new Map(),
		successorsUnchecked: 0,
		releases,
	};
}

describe("ambiguousNames", () => {
	it("lists each shared name once, whatever its case or spacing", () => {
		const names = ambiguousNames(input());
		expect(names).toHaveLength(1);
		expect(names[0]).toMatchObject({ value: "Abbey", rows: 2 });
		expect(names[0].candidates.map((c) => c.code)).toEqual([
			"E05000001",
			"E05000002",
		]);
	});

	it("keeps a name apart under different parents", () => {
		const base = input();
		base.primary.values[0].parent = { value: "Reading" };
		base.primary.values[2].parent = { value: "Merton" };
		expect(ambiguousNames(base)).toHaveLength(2);
	});
});

describe("applyChoices", () => {
	it("reads every row of a chosen name as that area", () => {
		const base = input();
		const key = nameKey(base.primary.values[0]);
		const diagnosis = diagnose(
			applyChoices(base, new Map([[key, "E05000002"]])),
		);
		expect(diagnosis.matched).toBe(3);
		expect(diagnosis.results.map((r) => r.area?.code)).toEqual([
			"E05000002",
			"E05000003",
			"E05000002",
		]);
		expect(diagnosis.findings.some((f) => f.id === "ambiguous")).toBe(
			false,
		);
	});

	it("leaves a name alone when the chosen code is not a candidate", () => {
		const base = input();
		const key = nameKey(base.primary.values[0]);
		const diagnosis = diagnose(applyChoices(base, new Map([[key, "X"]])));
		expect(diagnosis.matched).toBe(1);
	});

	it("settles the latest release by the same code", () => {
		const base = input([
			ambiguous(0, "Abbey"),
			{
				index: 1,
				value: "Castle",
				kind: "name",
				status: "matched",
				area: castle,
			},
			ambiguous(2, "abbey ", [abbeyA]),
		]);
		const key = nameKey(base.primary.values[0]);
		const diagnosis = diagnose(
			applyChoices(base, new Map([[key, "E05000002"]])),
		);
		expect(diagnosis.results[0]).toMatchObject({
			latestStatus: "matched",
			latestArea: { code: "E05000002" },
		});
		// The chosen area is not a candidate in the latest release.
		expect(diagnosis.results[2].latestStatus).toBe("ambiguous");
	});
});

describe("parentLabel", () => {
	const within = (geography: string, label: string) => ({
		relation: "within",
		counterpart: { geography, code: "X", labels: [label] },
	});

	it("names the local authority before wider areas", () => {
		expect(
			parentLabel({
				code: "E05000001",
				relationships: [
					within("region", "South East"),
					within("localAuthority", "Reading"),
				],
			}),
		).toBe("Reading");
	});

	it("names nothing when no area holds it", () => {
		expect(
			parentLabel({
				code: "E05000001",
				relationships: [
					{
						relation: "overlaps",
						counterpart: { geography: "constituency", code: "Y" },
					},
				],
			}),
		).toBeUndefined();
	});
});
