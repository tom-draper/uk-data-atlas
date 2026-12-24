import { WeightedCache } from "@uk-data-atlas/geography";
import type { PopulationObservation } from "@uk-data-atlas/measures";

export type RankingOrder = "asc" | "desc";

export type RankedObservation = PopulationObservation & {
	rank: number;
	tieCount: number;
};

/**
 * Rank a homogeneous source partition using competition ranking: tied values
 * share a rank and the following rank accounts for every preceding record
 * (1, 1, 3 rather than 1, 1, 2). Codes break display order only, never ties.
 */
export const rankObservations = (
	records: readonly PopulationObservation[],
	order: RankingOrder,
): RankedObservation[] => {
	const sorted = [...records].sort((left, right) => {
		const valueOrder =
			order === "desc"
				? right.value - left.value
				: left.value - right.value;
		return valueOrder || left.areaCode.localeCompare(right.areaCode);
	});
	const tieCounts = new Map<number, number>();
	for (const record of sorted) {
		tieCounts.set(record.value, (tieCounts.get(record.value) ?? 0) + 1);
	}
	let previousValue: number | undefined;
	let previousRank = 0;
	return sorted.map((record, index) => {
		const rank = previousValue === record.value ? previousRank : index + 1;
		previousValue = record.value;
		previousRank = rank;
		return { ...record, rank, tieCount: tieCounts.get(record.value) ?? 1 };
	});
};

/** One partition ranked in one order, read a page at a time. */
export type Ranking = {
	length: number;
	slice(start: number, end: number): RankedObservation[];
	positionOf(areaCode: string): number;
};

/**
 * Partitions ranked recently, as ranked rows. Paging through one ranks it
 * once. A partition is a dozen countries or 35,000 neighbourhoods, so the
 * limit is on rows, which cost around 150 bytes each.
 */
const MAX_RANKED_ROWS = 150_000;
const rankings = new WeightedCache<
	readonly PopulationObservation[],
	Partial<Record<RankingOrder, Ranking>>
>(MAX_RANKED_ROWS);

/**
 * `rankObservations` for a published partition, remembered for the most
 * recently ranked partitions. Keyed by the partition's records array, which
 * stays the same array for as long as it is held here.
 */
export const rankingOf = (
	records: readonly PopulationObservation[],
	order: RankingOrder,
): Ranking => {
	const orders = rankings.get(records) ?? {};
	const cached = orders[order];
	if (cached) return cached;
	const ranked = rankObservations(records, order);
	const positions = new Map(
		ranked.map((record, index) => [record.areaCode, index]),
	);
	const ranking: Ranking = {
		length: ranked.length,
		slice: (start, end) => ranked.slice(start, end),
		positionOf: (areaCode) => positions.get(areaCode) ?? -1,
	};
	orders[order] = ranking;
	rankings.set(records, orders, records.length * Object.keys(orders).length);
	return ranking;
};
