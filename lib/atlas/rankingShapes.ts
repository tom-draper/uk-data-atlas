import { ICB_ODS_TO_GSS } from "@uk-data-atlas/datasets";
import type { MapRanking, RankingTiles } from "@/lib/atlas/rankings";

/** A boundary release a ranking's areas can be drawn from. */
export type RankingBoundary = {
	year: number;
	tiles: RankingTiles;
	/** Each area's feature id in the tiles, by code. */
	ids: ReadonlyMap<string, number>;
};

/**
 * The most releases one map reads. A ranking can hold areas of several years,
 * such as the wards of councils that voted at different times.
 */
const MOST_RELEASES = 4;

/** The code an area has on its boundaries; NHS data uses codes of its own. */
const boundaryCode = (level: MapRanking["level"], code: string) =>
	level === "icb" ? (ICB_ODS_TO_GSS[code] ?? code) : code;

/**
 * A ranking with each area's boundary. The release that holds the most of its
 * areas comes first, the nearest in time where several hold as many, and each
 * one after adds areas those before it lack.
 */
export function withShapes(
	ranking: MapRanking,
	boundaries: readonly RankingBoundary[],
	year: number,
): MapRanking {
	const codes = ranking.areas.map(({ code }) =>
		boundaryCode(ranking.level, code),
	);
	const shapes = new Map<string, [number, number]>();
	const chosen: RankingBoundary[] = [];
	while (chosen.length < MOST_RELEASES && shapes.size < codes.length) {
		const missing = codes.filter((code) => !shapes.has(code));
		let best: { boundary: RankingBoundary; held: number } | null = null;
		for (const boundary of boundaries) {
			const held = missing.filter((code) =>
				boundary.ids.has(code),
			).length;
			if (held === 0) continue;
			const nearer =
				best !== null &&
				Math.abs(boundary.year - year) <
					Math.abs(best.boundary.year - year);
			if (!best || held > best.held || (held === best.held && nearer))
				best = { boundary, held };
		}
		if (!best) break;
		for (const code of missing) {
			const id = best.boundary.ids.get(code);
			if (id !== undefined) shapes.set(code, [chosen.length, id]);
		}
		chosen.push(best.boundary);
	}
	if (chosen.length === 0) return ranking;
	return {
		...ranking,
		tiles: chosen.map(({ tiles }) => tiles),
		areas: ranking.areas.map((area, index) => {
			const shape = shapes.get(codes[index]!);
			return shape ? { ...area, shape } : area;
		}),
	};
}
