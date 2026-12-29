import { PARTIES } from "@uk-data-atlas/datasets";
import type { AtlasLocation, AtlasMap } from "@/lib/atlas/pages";
import type { RankingContext } from "@/lib/atlas/rankingRows";
import { rankingRow } from "@/lib/atlas/rankingRows";
import {
	formatRankedValue,
	type MapRanking,
	type RankedArea,
	type RankingTiles,
} from "@/lib/atlas/rankings";
import { gazetteer } from "@/lib/data/gazetteer/static";

/**
 * A ranking as the map on its page draws it. The page renders the key; the
 * areas load with the map, as a map of every ward has thousands.
 */

/** One entry of a map's key: a step of the value's shade, or a party. */
export type MapKeyEntry = { label: string; colour?: string };

export type RankingMapArea = {
	/** An index into the map's tiles, and the area's id in them. */
	shape: [tiles: number, id: number];
	/** An index into the key. */
	key: number;
	rank: number;
	name: string;
	note?: string;
	value: string;
	/** The winning party, on a map coloured by it. */
	winner?: string;
	href?: string;
};

export type RankingMapData = {
	tiles: RankingTiles[];
	areas: RankingMapArea[];
};

export type Bounds = [west: number, south: number, east: number, north: number];

/** The most steps a map's shades have. */
export const MAP_STEPS = 6;

/** The atlas's colour for each party, by its name in the rankings. */
const PARTY_COLOURS: ReadonlyMap<string, string> = new Map(
	Object.entries({
		Labour: PARTIES.LAB,
		Conservative: PARTIES.CON,
		"Liberal Democrat": PARTIES.LD,
		Green: PARTIES.GREEN,
		"Reform UK": PARTIES.REF,
		SNP: PARTIES.SNP,
		"Plaid Cymru": PARTIES.PC,
		"Sinn Féin": PARTIES.SF,
		DUP: PARTIES.DUP,
		SDLP: PARTIES.SDLP,
		Alliance: PARTIES.APNI,
		UKIP: PARTIES.UKIP,
		Independent: PARTIES.IND,
		Other: PARTIES.OTHER,
	}).map(([name, { color }]) => [name, color]),
);
const OTHER = "Other";

/** Where an election ranking's columns name the winner, or -1. */
const winnerColumn = (ranking: MapRanking) =>
	(ranking.columns ?? []).findIndex(({ label }) => label === "Winner");

/**
 * Steps that each hold about as many areas as the next, highest first, since
 * a few areas far above the rest would leave equal steps nearly empty. Equal
 * values share a step.
 */
export function valueSteps(values: readonly number[]): number[] {
	const sorted = [...values].sort((a, b) => b - a);
	const distinct = new Set(sorted).size;
	const count = Math.min(MAP_STEPS, distinct);
	const steps = new Map<number, number>();
	let last = -1;
	let used = -1;
	sorted.forEach((value, index) => {
		if (steps.has(value)) return;
		const step = Math.floor((index * count) / sorted.length);
		// Steps that ties leave empty are closed up.
		if (step !== last) used += 1;
		last = step;
		steps.set(value, used);
	});
	return values.map((value) => steps.get(value)!);
}

/** "4 to 148 per km²": a range whose unit is written once. */
function valueRange(low: string, high: string) {
	if (low === high) return low;
	const unit = /\s.*$/.exec(high)?.[0];
	return `${unit && low.endsWith(unit) ? low.slice(0, -unit.length) : low} to ${high}`;
}

/** Each area's key entry, and the key, for a place's ranked areas. */
export function rankingMapKey(
	map: AtlasMap,
	ranking: MapRanking,
	areas: readonly RankedArea[],
): { entries: MapKeyEntry[]; keyOf: number[]; byWinner: boolean } {
	const column = winnerColumn(ranking);
	if (column >= 0) {
		const parties = areas.map((area) => {
			const name = String(area.extra?.[column] ?? OTHER);
			return PARTY_COLOURS.has(name) ? name : OTHER;
		});
		const won = new Map<string, number>();
		for (const party of parties) won.set(party, (won.get(party) ?? 0) + 1);
		const names = [...won.keys()].sort(
			(a, b) =>
				Number(a === OTHER) - Number(b === OTHER) ||
				won.get(b)! - won.get(a)!,
		);
		return {
			entries: names.map((name) => ({
				label: `${name} ${won.get(name)!.toLocaleString("en-GB")}`,
				colour: PARTY_COLOURS.get(name)!,
			})),
			keyOf: parties.map((party) => names.indexOf(party)),
			byWinner: true,
		};
	}
	const keyOf = valueSteps(areas.map(({ value }) => value));
	const ranges: { high: number; low: number }[] = [];
	areas.forEach(({ value }, index) => {
		const range = ranges[keyOf[index]!];
		if (!range) ranges[keyOf[index]!] = { high: value, low: value };
		else {
			range.high = Math.max(range.high, value);
			range.low = Math.min(range.low, value);
		}
	});
	return {
		entries: ranges.map(({ high, low }) => ({
			label: valueRange(
				formatRankedValue(map, low),
				formatRankedValue(map, high),
			),
		})),
		keyOf,
		byWinner: false,
	};
}

/** What a page's map draws, or null where no boundaries hold its areas. */
export function rankingMapData(
	context: RankingContext,
	areas: readonly RankedArea[],
): RankingMapData | null {
	const { map, ranking } = context;
	if (!ranking.tiles) return null;
	const { keyOf, byWinner } = rankingMapKey(map, ranking, areas);
	const column = winnerColumn(ranking);
	return {
		tiles: ranking.tiles,
		areas: areas.flatMap((area, index) => {
			if (!area.shape) return [];
			const { rank, name, note, value, href } = rankingRow(
				context,
				area,
				index,
			);
			return [
				{
					shape: area.shape,
					key: keyOf[index]!,
					rank,
					name,
					...(note ? { note } : {}),
					value,
					...(byWinner
						? { winner: String(area.extra?.[column] ?? OTHER) }
						: {}),
					...(href ? { href } : {}),
				},
			];
		}),
	};
}

const UNITED_KINGDOM: Bounds = [-8.6, 49.9, 1.8, 60.9];

/** The box a place's map opens on. */
export const locationBounds = (location: AtlasLocation): Bounds =>
	gazetteer.boundsOf(location.name) ?? UNITED_KINGDOM;
