import { describe, expect, it } from "vitest";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets";
import { getChartDefinitions } from "@/lib/datasets/types";
import { defineValueCard } from "@/lib/datasets/valueCard";
import { resolveValueCardStats } from "@/lib/cards/valueCardStats";
import type { SelectedArea } from "@/lib/types";

const area = (
	type: SelectedArea["type"],
	code: string,
	data: unknown = null,
): SelectedArea => ({ type, code, name: code, data }) as SelectedArea;

const cardOf = (type: string) =>
	CHART_DATASET_DEFINITIONS.find((definition) => definition.type === type)!
		.chart.card!;

type Claimants = { totalRate: number; youthRate: number };

// A rate card with a secondary figure, as the claimant card was before it
// became a history card.
const claimantCard = defineValueCard<
	{ data: Record<string, Claimants> },
	Claimants,
	Claimants
>({
	heading: "Claimant Count",
	source: "ONS/Nomis",
	maximum: 10,
	value: (stats) => stats.totalRate,
	secondary: (stats) => `${stats.youthRate.toFixed(1)}% youth`,
});
const claimants = {
	boundaryType: "localAuthority",
	boundaryYear: 2023,
	data: {
		E08000001: {
			totalCount: 9_000,
			totalRate: 4.25,
			youthCount: 1_000,
			youthRate: 5.5,
		},
	},
};
const toBolton = { getLadForWard: () => "E08000001" };

describe("resolveValueCardStats", () => {
	it("shows the aggregate when no area is selected", () => {
		expect(
			resolveValueCardStats(
				claimantCard,
				claimants,
				{ totalRate: 3, youthRate: 4 },
				null,
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 3, secondary: "4.0% youth" },
			viaLocalAuthority: false,
		});
	});

	it("reads a local authority's own record", () => {
		expect(
			resolveValueCardStats(
				claimantCard,
				claimants,
				null,
				area("localAuthority", "E08000001"),
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 4.25, secondary: "5.5% youth" },
			viaLocalAuthority: false,
		});
	});

	it("rolls a ward up to its authority and says so", () => {
		expect(
			resolveValueCardStats(
				claimantCard,
				claimants,
				null,
				area("ward", "E05000001"),
				toBolton,
				false,
			),
		).toMatchObject({ stats: { value: 4.25 }, viaLocalAuthority: true });
	});

	it("maps an authority code into the dataset's boundary vintage", () => {
		expect(
			resolveValueCardStats(
				claimantCard,
				claimants,
				null,
				area("localAuthority", "E06000999"),
				{
					getCodeForYear: (_type, code, year) =>
						code === "E06000999" && year === 2023
							? "E08000001"
							: undefined,
				},
				false,
			)?.stats.value,
		).toBe(4.25);
	});

	it("reports nothing for an area the dataset does not cover", () => {
		expect(
			resolveValueCardStats(
				claimantCard,
				claimants,
				null,
				area("constituency", "E14000001"),
				toBolton,
				false,
			),
		).toBeNull();
	});

	it("looks waiting times up through the authority's care board", () => {
		const waiting = {
			boundaryType: "localAuthority",
			boundaryYear: 2025,
			ladToIcb: { E08000001: "E54000057" },
			data: {
				E54000057: {
					icbCode: "E54000057",
					icbName: "Greater Manchester",
					total: 100,
					over18Weeks: 36,
					pctOver18Weeks: 36,
				},
			},
		};
		expect(
			resolveValueCardStats(
				cardOf("nhs-waiting"),
				waiting,
				null,
				area("ward", "E05000001"),
				toBolton,
				false,
			),
		).toEqual({
			stats: { value: 36, secondary: "target <8%" },
			viaLocalAuthority: true,
		});
	});

	it("treats an unattributed crime total as missing", () => {
		const crime = {
			boundaryType: "localAuthority",
			boundaryYear: 2023,
			data: { E08000001: { totalRecordedCrime: 0 } },
		};
		const card = cardOf("crime");
		expect(
			resolveValueCardStats(
				card,
				crime,
				null,
				area("localAuthority", "E08000001"),
				undefined,
				false,
			),
		).toBeNull();
		expect(
			resolveValueCardStats(
				card,
				crime,
				{ totalRecordedCrime: 12_345 },
				null,
				undefined,
				false,
			)?.stats.value,
		).toBe(12_345);
	});

	it("sums jobs across a selected area and reads a local authority record", () => {
		const jobs = {
			boundaryType: "localAuthority",
			boundaryYear: 2023,
			data: {
				E08000001: {
					ladCode: "E08000001",
					ladName: "Bolton",
					totalJobs: 90_000,
				},
			},
		};
		const card = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "jobs",
		)!.chart.card!;

		expect(
			resolveValueCardStats(
				card,
				jobs,
				{ totalJobs: 250_000 },
				null,
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 250_000, secondary: undefined },
			viaLocalAuthority: false,
		});
		expect(
			resolveValueCardStats(
				card,
				jobs,
				null,
				area("localAuthority", "E08000001"),
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 90_000, secondary: undefined },
			viaLocalAuthority: false,
		});
	});

	it("shows total electricity use", () => {
		const electricity = {
			boundaryType: "localAuthority",
			boundaryYear: 2025,
			data: {
				E08000001: {
					ladCode: "E08000001",
					ladName: "Bolton",
					domesticGwh: 120,
					nonDomesticGwh: 80,
					allMetersGwh: 200,
					metersThousands: 50,
				},
			},
		};
		const card = cardOf("electricity-consumption");

		expect(
			resolveValueCardStats(
				card,
				electricity,
				{
					domesticGwh: 300,
					nonDomesticGwh: 200,
					allMetersGwh: 500,
					metersThousands: 125,
				},
				null,
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 500, secondary: "All meters total" },
			viaLocalAuthority: false,
		});
		expect(
			resolveValueCardStats(
				card,
				electricity,
				null,
				area("localAuthority", "E08000001"),
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 200, secondary: "All meters total" },
			viaLocalAuthority: false,
		});
	});

	it("shows total gas use", () => {
		const gas = {
			boundaryType: "localAuthority",
			boundaryYear: 2025,
			data: {
				E08000001: {
					ladCode: "E08000001",
					ladName: "Bolton",
					domesticGwh: 480,
					nonDomesticGwh: 120,
					allMetersGwh: 600,
					metersThousands: 50,
				},
			},
		};
		const card = cardOf("gas-consumption");

		expect(
			resolveValueCardStats(
				card,
				gas,
				{
					domesticGwh: 800,
					nonDomesticGwh: 200,
					allMetersGwh: 1_000,
					metersThousands: 100,
				},
				null,
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 1_000, secondary: "All meters total" },
			viaLocalAuthority: false,
		});
	});

	it("shows ITL3 GDP and GVA", () => {
		const regionalGdp = {
			boundaryType: "itl3",
			boundaryYear: 2025,
			data: {
				T1: {
					itlCode: "T1",
					itlName: "One",
					gvaMillionGbp: 2_000,
					gdpMillionGbp: 2_200,
				},
			},
		};
		const card = cardOf("regional-gdp");

		expect(
			resolveValueCardStats(
				card,
				regionalGdp,
				{ gvaMillionGbp: 5_000, gdpMillionGbp: 5_500 },
				null,
				undefined,
				false,
			),
		).toEqual({
			stats: { value: 5_500 },
			viaLocalAuthority: false,
		});
	});

	it("formats declared additional dwellings with UK digit grouping", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "net-additional-dwellings",
		)!;
		expect(chart.map?.legend?.format?.(1234, {} as never)).toBe("1,234");
	});
	it("formats declared education budgets as thousands of pounds", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "local-government-finance",
		)!;
		expect(chart.chart.card?.prefix).toBe("£");
		expect(chart.map?.legend?.format?.(12345, {} as never)).toBe(
			"£12,345k",
		);
	});
	it("formats declared long-term support client counts", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "adult-social-care-activity",
		)!;
		expect(chart.map?.legend?.format?.(1234, {} as never)).toBe("1,234");
	});
	it("formats declared social care outcomes as a score", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "adult-social-care-outcomes",
		)!;
		expect(chart.map?.legend?.format?.(18.3, {} as never)).toBe("18.3");
	});
	it("formats declared housing affordability as an earnings ratio", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "housing-affordability",
		)!;
		expect(chart.map?.legend?.format?.(9, {} as never)).toBe("9×");
	});
	it("formats declared council tax values as pounds", () => {
		const chart = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "council-tax",
		)!;
		expect(chart.chart.card?.prefix).toBe("£");
		expect(chart.map?.legend?.format?.(2208, {} as never)).toBe("£2208");
	});
	it("falls back to the map's hover record only for the active indicator", () => {
		const councilTax = {
			boundaryType: "localAuthority",
			boundaryYear: 2026,
			data: {},
		};
		const hovered = area("ward", "E05000001", { value: 2_100 });
		const card = CHART_DATASET_DEFINITIONS.find(
			({ type }) => type === "council-tax",
		)!.chart.card!;
		expect(
			resolveValueCardStats(
				card,
				councilTax,
				null,
				hovered,
				undefined,
				true,
			),
		).toEqual({
			stats: { value: 2_100, secondary: "Avg Band D" },
			viaLocalAuthority: false,
		});
		expect(
			resolveValueCardStats(
				card,
				councilTax,
				null,
				hovered,
				undefined,
				false,
			),
		).toBeNull();
	});
});

describe("value card registrations", () => {
	it("gives every chart rendered by the shared card a declaration", () => {
		const charts = CHART_DATASET_DEFINITIONS.flatMap((definition) =>
			getChartDefinitions(definition),
		).filter(
			(chart) => chart.componentPath === "@/components/charts/ValueCard",
		);

		expect(charts.length).toBeGreaterThan(0);
		for (const chart of charts) expect(chart.card, chart.key).toBeDefined();
	});

	describe("an LSOA dataset", () => {
		const fuelCard = (measure: "rate" | "count") =>
			CHART_DATASET_DEFINITIONS.find(
				({ type }) => type === "fuel-poverty",
			)!.chart.cardForOptions!({
				"fuel-poverty": { measure },
			} as never);
		const lsoas = {
			boundaryType: "lsoa",
			boundaryYear: 2021,
			data: {
				E01000001: {
					householdCount: 100,
					fuelPoorHouseholdCount: 12,
					fuelPovertyRate: 12,
				},
				E01000002: {
					householdCount: 300,
					fuelPoorHouseholdCount: 48,
					fuelPovertyRate: 16,
				},
			},
		};
		const byLad = { E09000001: Object.values(lsoas.data) };

		it("shows a ward its authority's LSOAs pooled, not averaged", () => {
			const resolved = resolveValueCardStats(
				fuelCard("rate"),
				lsoas,
				undefined,
				area("ward", "E05000001"),
				{ getLadForWard: () => "E09000001" },
				false,
				byLad,
			);
			expect(resolved?.viaLocalAuthority).toBe(true);
			expect(resolved?.stats.value).toBeCloseTo(15);
			expect(resolved?.stats.secondary).toBe("60 affected");
		});

		it("shows an LSOA its own record, and a count with its rate", () => {
			const resolved = resolveValueCardStats(
				fuelCard("count"),
				lsoas,
				undefined,
				area("lsoa", "E01000002"),
				undefined,
				false,
				byLad,
			);
			expect(resolved?.viaLocalAuthority).toBe(false);
			expect(resolved?.stats.value).toBe(48);
			expect(resolved?.stats.secondary).toBe("16.0%");
		});

		it("shows nothing until the LSOA to authority lookup has loaded", () => {
			expect(
				resolveValueCardStats(
					fuelCard("rate"),
					lsoas,
					undefined,
					area("localAuthority", "E09000001"),
					undefined,
					false,
					null,
				),
			).toBeNull();
		});

		it("repeats the same figures from the cache and recomputes for another combiner", () => {
			const resolve = (card: ReturnType<typeof fuelCard>) =>
				resolveValueCardStats(
					card,
					lsoas,
					undefined,
					area("localAuthority", "E09000001"),
					undefined,
					false,
					byLad,
				);
			const card = fuelCard("rate");
			const first = resolve(card);
			expect(first?.viaLocalAuthority).toBe(true);
			expect(resolve(card)).toEqual(first);
			const other = { ...card, fromLsoas: () => ({ value: 1 }) };
			expect(resolve(other as typeof card)?.stats.value).toBe(1);
			expect(resolve(card)).toEqual(first);
		});
	});

	describe("county and unitary authority datasets", () => {
		const rateCard = defineValueCard<
			{ data: Record<string, { rate: number }> },
			{ rate: number }
		>({
			heading: "Rate",
			source: "Test",
			maximum: 100,
			value: (record) => record.rate,
		});
		const counties = {
			boundaryType: "countyAndUnitaryAuthority",
			boundaryYear: 2025,
			data: { E10000003: { rate: 12 }, E06000063: { rate: 30 } },
		};
		const resolve = (selected: SelectedArea) =>
			resolveValueCardStats(
				rateCard,
				counties,
				undefined,
				selected,
				undefined,
				false,
			);

		it("shows a district its county's figures", () => {
			const resolved = resolve(area("localAuthority", "E07000008"));
			expect(resolved?.stats.value).toBe(12);
			expect(resolved?.viaLocalAuthority).toBe(true);
		});

		it("shows a unitary authority its own figures", () => {
			expect(
				resolve(area("localAuthority", "E06000063"))?.stats.value,
			).toBe(30);
			expect(
				resolve(area("countyAndUnitaryAuthority", "E06000063"))
					?.viaLocalAuthority,
			).toBe(false);
		});
	});

	it("shows a unitary authority a local authority dataset's figures", () => {
		const resolved = resolveValueCardStats(
			claimantCard,
			claimants,
			undefined,
			area("countyAndUnitaryAuthority", "E08000001"),
			undefined,
			false,
		);
		expect(resolved?.stats.value).toBe(4.25);
	});
});
