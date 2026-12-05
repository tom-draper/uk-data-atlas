// lib/types/housePrice.ts
import { type WardYear } from "../data/boundaries/years.ts";

export interface HousePriceWardData {
	ladCode: string;
	ladName: string;
	wardCode: string;
	wardName: string;
	/**
	 * The code the publisher used, where the loader moved the ward onto a
	 * newer one so the map joins. Absent when the two are the same.
	 */
	sourceWardCode?: string;
	/** Median price paid, by calendar year. */
	prices: Record<number, number>;
	/** Mean price paid, by calendar year. */
	meanPrices: Record<number, number>;
	/**
	 * Residential sales, by calendar year: the count each mean price was
	 * taken over. Absent from editions compiled before it was read.
	 */
	sales?: Record<number, number>;
}

export type HousePriceYear = 2023;

export interface HousePriceDataset {
	id: string;
	type: "house-price";
	year: HousePriceYear;
	boundaryYear: WardYear;
	boundaryType: "ward";
	data: Record<string, HousePriceWardData>;
}

export type AggregatedHousePriceData = {
	averagePrice: number;
	averageMeanPrice: number;
	wardCount: number;
};
