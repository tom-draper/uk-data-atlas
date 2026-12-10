import type { Gazetteer } from "./gazetteer/gazetteer";
import { gazetteer } from "./gazetteer/static";
import {
	REGION_CHUNK_KEYS,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";

export { REGION_CHUNK_KEYS, type RegionChunkKey };

const COUNTRY_CHUNKS: Record<string, readonly RegionChunkKey[]> = {
	England: REGION_CHUNK_KEYS.slice(0, 9),
	Scotland: ["Scotland"],
	Wales: ["Wales"],
	"Northern Ireland": ["Northern Ireland"],
	"United Kingdom": REGION_CHUNK_KEYS,
};

/** The chunk a local authority belongs to, or null when it has none. */
export const regionForLadIn = (
	source: Gazetteer,
	code: string,
): RegionChunkKey | null => {
	const region = source
		.ancestors(code)
		.find((entry) => entry.level === "region")?.code;
	if (region && REGION_CHUNK_KEYS.includes(region as RegionChunkKey))
		return region as RegionChunkKey;
	if (code.startsWith("S")) return "Scotland";
	if (code.startsWith("W")) return "Wales";
	if (code.startsWith("N")) return "Northern Ireland";
	return null;
};

const regionForLad = (code: string) => regionForLadIn(gazetteer, code);

/**
 * Region chunks are an efficient first fetch for the named location. The
 * worker then applies the exact LAD/overlap filter before returning records to
 * the UI. Returning null keeps an unknown or legacy location on the safe full
 * payload fallback.
 */
export const regionChunksForLocation = (
	location: string,
): readonly RegionChunkKey[] | null => {
	const countryChunks = COUNTRY_CHUNKS[location];
	if (countryChunks) return countryChunks;

	const members = gazetteer.namedLocation(location)?.memberCodes;
	if (!members?.length) return null;
	const regions = new Set<RegionChunkKey>();
	for (const member of members) {
		const region = regionForLad(member);
		if (!region) return null;
		regions.add(region);
	}
	return regions.size > 0 ? [...regions] : null;
};

export const regionChunkPath = (precompiledFile: string, region: string) =>
	`/data/datasets/chunks/${precompiledFile}/${region}.json`;

/** Each place's population, written beside a dataset's regional chunks. */
export const locationPopulationsPath = (precompiledFile: string) =>
	`/data/datasets/chunks/${precompiledFile}/location-populations.json`;
