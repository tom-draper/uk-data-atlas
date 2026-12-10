"use client";

import { useEffect, useState } from "react";
import { getChartDatasetDefinition } from "@/lib/datasets";
import { withCDN } from "@/lib/data/cdn";
import { locationPopulationsPath } from "@/lib/data/datasetRegionChunks";

type LocationPopulations = Record<string, number>;

let request: Promise<LocationPopulations | null> | null = null;

const isLocationPopulations = (value: unknown): value is LocationPopulations =>
	!!value &&
	typeof value === "object" &&
	!Array.isArray(value) &&
	Object.values(value).every((population) => typeof population === "number");

const loadLocationPopulations = () => {
	if (request) return request;
	const file = getChartDatasetDefinition("population")?.precompiledFile;
	if (!file) return (request = Promise.resolve(null));
	request = fetch(withCDN(locationPopulationsPath(file)))
		.then((response) => (response.ok ? response.json() : null))
		.then((value: unknown) => (isLocationPopulations(value) ? value : null))
		.catch(() => {
			// Let a later mount try again after a network failure.
			request = null;
			return null;
		});
	return request;
};

/**
 * Each place's population, for ordering the atlas's Locations list.
 *
 * Fetched on its own rather than read from the population dataset, which is
 * queued behind most other chart datasets and is not loaded at all when every
 * population card is hidden. `undefined` until it arrives, and when the data
 * release predates the file.
 */
export function useLocationPopulations(): LocationPopulations | undefined {
	const [populations, setPopulations] = useState<LocationPopulations>();
	useEffect(() => {
		let active = true;
		loadLocationPopulations().then((value) => {
			if (active && value) setPopulations(value);
		});
		return () => {
			active = false;
		};
	}, []);
	return populations;
}
