/** A figure for each period, oldest first. */
export type Series = readonly (readonly [string, number])[];

/** What the mosaic draws for one council. */
export interface PlaceProfile {
	code: string;
	name: string;
	population: Series;
	housePrice: Series;
	/** Percent of residents aged 16 to 64, monthly. */
	claimants: Series;
	fullFibre: number;
	/** Tonnes of CO2e per resident. */
	emissions: Series;
	/** Households at the 2021 census. */
	tenure: Record<"total" | "owned" | "shared" | "social" | "private", number>;
	/** People in work at the 2021 census. */
	work: Record<"total" | "home" | "car" | "transit" | "active", number>;
	life: { women: Series; men: Series };
	remain: number;
	leave: number;
	gcse: number;
	chargers: number;
}

/** Votes cast at one general election, in five party groups. */
export interface ElectionShares {
	date: string;
	votes: Record<"con" | "lab" | "lib" | "nat" | "other", number>;
}
