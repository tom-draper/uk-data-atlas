/** One national figure over the years, as `scripts/update-history.mts` writes it. */
export type HistorySeries = {
	/** The first year, then a value for it and every year after. */
	from: number;
	values: number[];
	/** The newest figure, often a month newer than the last full year. */
	latest: { value: number; when: string };
	/** The day the publisher last updated it, where it says. */
	released?: string;
};

export type HistoryFile = Record<
	| "bankRate"
	| "cpi"
	| "debt"
	| "gdpPerHead"
	| "housePrice"
	| "pay"
	| "population"
	| "realPay"
	| "rpi"
	| "unemployment",
	HistorySeries
>;
