import { describe, expect, it } from "vitest";
import {
	earlierUncontested,
	earlierWinners,
} from "@/components/places/PlaceElections";
import {
	compilePlaceElections,
	type SourceEdition,
} from "@/lib/places/elections";

const editions: SourceEdition[] = [
	{
		year: 2022,
		data: {
			W1: { ladCode: "E07000001", partyVotes: { LAB: 900, CON: 1000 } },
			W2: { ladCode: "E07000001", partyVotes: { LAB: 700, CON: 300 } },
		},
	},
	{
		year: 2024,
		results: { W1: "LAB" },
		data: {
			// The source gives no council this year; the lookup does.
			W1: {
				ladCode: "Unknown",
				turnoutPercent: 31.24,
				partyVotes: { CON: 500, LAB: 600, GREEN: 0 },
			},
		},
	},
];

describe("compilePlaceElections", () => {
	const compiled = compilePlaceElections(editions, { W1: "E06000099" });

	it("keeps each ward's latest result and its earlier winners", () => {
		expect(compiled.wards.W1).toEqual({
			latest: {
				year: 2024,
				winner: "LAB",
				turnout: 31.2,
				votes: [
					["LAB", 600],
					["CON", 500],
				],
			},
			earlier: [[2022, "CON"]],
		});
		expect(compiled.wards.W2?.latest).not.toHaveProperty("turnout");
	});

	it("keeps elections filled without a poll, leaving councils to votes", () => {
		const { wards, councils } = compilePlaceElections(
			[
				...editions,
				{
					year: 2019,
					results: { W1: "CON", W3: "IND", W4: "LAB" },
					data: {
						W1: { partyVotes: { CON: 0 } },
						W3: {
							ladCode: "E07000001",
							partyVotes: { CON: 0, IND: 0 },
						},
						// No votes published isn't the same as no poll.
						W4: { partyVotes: {} },
					},
				},
			],
			{},
		);
		expect(wards.W1).toMatchObject({
			latest: { year: 2024 },
			earlier: [[2022, "CON"]],
			earlierUncontested: [{ year: 2019, unopposed: ["CON"] }],
		});
		expect(wards.W3).toEqual({
			latest: { year: 2019, unopposed: ["IND", "CON"] },
			earlier: [],
		});
		expect(wards.W4).toBeUndefined();
		expect(councils.E07000001?.map(({ year }) => year)).toEqual([2022]);
	});

	it("sums each council's wards, preferring the source's council", () => {
		expect(compiled.councils.E07000001).toEqual([
			{
				year: 2022,
				wards: 2,
				won: [
					["CON", 1],
					["LAB", 1],
				],
				share: [
					["LAB", 55.2],
					["CON", 44.8],
				],
			},
		]);
		expect(compiled.councils.E06000099?.[0]?.year).toBe(2024);
	});
});

describe("earlierWinners", () => {
	it("joins a party's run of wins into one span", () => {
		expect(
			earlierWinners([
				[2023, "CON"],
				[2022, "CON"],
				[2019, "CON"],
			]),
		).toBe(
			"Conservative also won every earlier election in the data (2019 to 2023).",
		);
		expect(
			earlierWinners([
				[2023, "LAB"],
				[2022, "CON"],
				[2021, "CON"],
			]),
		).toBe("Earlier winners: Labour (2023), Conservative (2021 to 2022).");
	});

	it("says only contested elections were won when others had no poll", () => {
		expect(earlierWinners([[2015, "CON"]], true)).toBe(
			"Conservative won the earlier contested election in the data (2015).",
		);
	});
});

describe("earlierUncontested", () => {
	it("names everyone elected without a vote", () => {
		expect(
			earlierUncontested([{ year: 2019, unopposed: ["IND", "CON"] }]),
		).toBe(
			"Uncontested, so elected without a vote: Independent and Conservative (2019).",
		);
	});
});
