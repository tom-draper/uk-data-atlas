import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BUILD_STATE = join(
	process.cwd(),
	"data/build/map-resources/build-state.json",
);

/** One kind of boundary file, counted across every release that has it. */
export interface BoundaryFileSize {
	releases: number;
	bytes: number;
	/** The middle release, so a typical download is not read off the total. */
	medianBytes: number;
}

export interface BoundaryFiles {
	pmtiles: BoundaryFileSize;
	/** The full-detail tier, the largest GeoParquet a release offers. */
	geoparquet: BoundaryFileSize;
}

interface Descriptor {
	tiles?: { bytes?: number };
	features?: { tier: string; format: string; bytes?: number }[];
}

const sizeOf = (sizes: number[]): BoundaryFileSize => {
	const sorted = [...sizes].sort((a, b) => a - b);
	return {
		releases: sorted.length,
		bytes: sorted.reduce((sum, bytes) => sum + bytes, 0),
		medianBytes: sorted[Math.floor(sorted.length / 2)] ?? 0,
	};
};

/**
 * The sizes of the boundary files, read from the map-resource build, or null
 * when there is no build here, so the page quotes only measured figures.
 * Releases that cannot be tiled still offer a GeoParquet download, so they
 * count towards it though they have no PMTiles.
 */
export const readBoundaryFiles = (): BoundaryFiles | null => {
	if (!existsSync(BUILD_STATE)) return null;
	try {
		const state = JSON.parse(readFileSync(BUILD_STATE, "utf8")) as Record<
			string,
			{ descriptor?: Descriptor; unavailable?: Descriptor }
		>;
		const pmtiles: number[] = [];
		const geoparquet: number[] = [];
		for (const entry of Object.values(state)) {
			const release = entry.descriptor ?? entry.unavailable;
			const tiles = entry.descriptor?.tiles?.bytes;
			if (tiles) pmtiles.push(tiles);
			const full = release?.features?.find(
				(feature) =>
					feature.tier === "full" &&
					feature.format === "geoparquet-1.1",
			)?.bytes;
			if (full) geoparquet.push(full);
		}
		if (pmtiles.length === 0 && geoparquet.length === 0) return null;
		return { pmtiles: sizeOf(pmtiles), geoparquet: sizeOf(geoparquet) };
	} catch {
		return null;
	}
};
