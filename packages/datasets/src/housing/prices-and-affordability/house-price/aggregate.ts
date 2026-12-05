import type {
	AggregatedHousePriceData,
	HousePriceWardData,
} from "../../../types/housePrice.ts";

const YEAR = 2023;

const mean = (values: number[]) =>
	values.length === 0
		? 0
		: values.reduce((total, value) => total + value, 0) / values.length;

/**
 * The mean price over every sale in the wards: each ward's mean weighted by
 * its sales. Where a ward's sales are not held, the wards' means are averaged
 * instead, which weights a quiet ward the same as a busy one.
 */
const meanPrice = (records: HousePriceWardData[]) => {
	const priced = records.filter(
		(ward) => ward.meanPrices[YEAR] !== undefined,
	);
	const weighted = priced.every((ward) => (ward.sales?.[YEAR] ?? 0) > 0);
	if (!weighted || priced.length === 0)
		return mean(priced.map((ward) => ward.meanPrices[YEAR]!));
	let total = 0;
	let sales = 0;
	for (const ward of priced) {
		total += ward.meanPrices[YEAR]! * ward.sales![YEAR]!;
		sales += ward.sales![YEAR]!;
	}
	return total / sales;
};

/** The mean of the wards' median prices, as a median cannot be combined. */
export function aggregateHousePrices(
	records: HousePriceWardData[],
): AggregatedHousePriceData {
	const median = records.flatMap((ward) => ward.prices[YEAR] ?? []);
	return {
		averagePrice: mean(median),
		averageMeanPrice: meanPrice(records),
		wardCount: median.length,
	};
}
