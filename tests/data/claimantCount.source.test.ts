import { describe, expect, it } from "vitest";
import {
	addMergedClaimantAuthorities,
	CLAIMANT_COUNT_LAD_PREDECESSORS,
	claimantCountStatisticsPart,
} from "@uk-data-atlas/datasets/build";
import type { ClaimantFigures } from "@uk-data-atlas/datasets/build";

describe("addMergedClaimantAuthorities", () => {
	const sourceRecords = () =>
		Object.fromEntries(
			Object.values(CLAIMANT_COUNT_LAD_PREDECESSORS)
				.flatMap(({ predecessors }) => predecessors)
				.map((code, index) => [
					code,
					{
						name: code,
						totalCount: (index + 1) * 100,
						totalRate: 1,
						youthCount: (index + 1) * 10,
					},
				]),
		) as Record<string, ClaimantFigures>;
	const population = () =>
		Object.fromEntries(
			Object.entries(CLAIMANT_COUNT_LAD_PREDECESSORS).map(
				([target, { predecessors }]) => [
					target,
					predecessors.length * 10_000,
				],
			),
		) as Record<string, number>;

	it("sums abolished districts and derives the replacement authority rate", () => {
		const records = sourceRecords();

		addMergedClaimantAuthorities(records, population());

		const somerset = records.E06000066;
		expect(somerset).toMatchObject({
			name: "Somerset",
			totalCount: 6_200,
			youthCount: 620,
			totalRate: 15.5,
		});
	});

	it("does not replace a record supplied for the current authority", () => {
		const records = sourceRecords();
		records.E06000063 = {
			name: "Native Cumberland",
			totalCount: 99,
			totalRate: 1,
			youthCount: 9,
		};

		addMergedClaimantAuthorities(records, population());

		expect(records.E06000063.name).toBe("Native Cumberland");
	});
});

describe("claimantCountStatisticsPart", () => {
	const benefit =
		"Benefit: Total (all UC and JSA claimants); Gender: Total; ";
	const header = [
		"geography",
		"geography code",
		`${benefit}Age: All categories: Age 16+; measure: Claimant count; measures: Value`,
		`${benefit}Age: All categories: Age 16+; measure: Claimants as a proportion of residents aged 16-64; measures: Value`,
		`${benefit}Age: Aged 16-24; measure: Claimant count; measures: Value`,
	];
	const csv = (rows: string[][]) =>
		[header, ...rows]
			.map((row) => row.map((cell) => `"${cell}"`).join(","))
			.join("\n");

	it("stores no rate for a former district the source gives no rate", async () => {
		const districts = Object.values(
			CLAIMANT_COUNT_LAD_PREDECESSORS,
		).flatMap(({ predecessors }) => predecessors);
		const population = [
			"title",
			"ladcode23,laname23,country,sex,age,population_2024",
			...Object.keys(CLAIMANT_COUNT_LAD_PREDECESSORS).map(
				(code) => `${code},Merged,E,F,30,10000`,
			),
		].join("\n");

		const [part] = await claimantCountStatisticsPart(
			async () =>
				csv([
					["Example", "E06000001", "250", "2.5", "50"],
					...districts.map((code) => [code, code, "100", "", "10"]),
				]),
			async () => population,
		);

		const rateOf = (code: string) =>
			part.records
				.find((record) => record.code === code)
				?.values.filter(({ measure }) => measure === "claimant-rate");
		expect(rateOf("E06000001")).toEqual([
			{ measure: "claimant-rate", value: 2.5 },
		]);
		for (const code of districts) expect(rateOf(code)).toEqual([]);
		// The authority that replaced them still gets a rate from its residents.
		expect(rateOf("E06000066")).toEqual([
			{ measure: "claimant-rate", value: 4 },
		]);
	});
});
