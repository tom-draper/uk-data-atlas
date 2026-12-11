import { loadRanking } from "@/lib/atlas/rankingPages";
import { headlineMeasures } from "@/lib/places/headlines";
import type { PlaceGeography } from "@uk-data-atlas/catalogue/place-profile";

/**
 * The areas most like an area: those whose values sit nearest its own across
 * a few measures, each value read as where it ranks among every area on that
 * measure, so pay and life expectancy weigh alike. Not the areas nearby: those
 * are its neighbours.
 */

type Measure = { map: string; column?: number; label: string };

/** Elections describe a vote, not the place, so neither counts here. */
const NOT_A_TRAIT = new Set(["brexit", "general-election"]);

const MEASURES: Partial<Record<PlaceGeography, readonly Measure[]>> = {
	localAuthority: headlineMeasures("localAuthority").filter(
		({ map }) => !NOT_A_TRAIT.has(map),
	),
	ward: [
		{ map: "house-price", label: "House prices" },
		{ map: "population-age", label: "Median age" },
		{ map: "population-density", label: "Population density" },
	],
};

/** An area needs this share of the measures for a match to mean much. */
const MIN_SHARED = 0.6;

type Table = {
	measures: readonly Measure[];
	/** Each area's name, and its percentile on each measure it has. */
	areas: Map<string, { name: string; at: Map<number, number> }>;
};

const tables = new Map<PlaceGeography, Promise<Table | null>>();

async function buildTable(geography: PlaceGeography): Promise<Table | null> {
	const measures = MEASURES[geography];
	if (!measures) return null;
	const areas: Table["areas"] = new Map();
	const rankings = await Promise.all(
		measures.map(({ map }) => loadRanking(map).catch(() => null)),
	);
	rankings.forEach((ranking, index) => {
		if (!ranking) return;
		const { column } = measures[index]!;
		const values = ranking.areas.flatMap((area) => {
			const value =
				column === undefined ? area.value : area.extra?.[column];
			return typeof value === "number" && Number.isFinite(value)
				? [{ area, value }]
				: [];
		});
		const sorted = values.map(({ value }) => value).sort((a, b) => a - b);
		/** How many values sit below a value, or at or below it if `orEqual`. */
		const count = (value: number, orEqual: boolean) => {
			let low = 0;
			let high = sorted.length;
			while (low < high) {
				const middle = (low + high) >> 1;
				const at = sorted[middle]!;
				if (at < value || (orEqual && at === value)) low = middle + 1;
				else high = middle;
			}
			return low;
		};
		for (const { area, value } of values) {
			const lower = count(value, false);
			const equal = count(value, true) - lower;
			const entry = areas.get(area.code) ?? {
				name: area.name,
				at: new Map(),
			};
			entry.at.set(index, (lower + equal / 2) / sorted.length);
			areas.set(area.code, entry);
		}
	});
	return { measures, areas };
}

export type SimilarArea = { code: string; name: string };

export type SimilarAreas = {
	/** The measures the match was made on, as the area's page names them. */
	measures: string[];
	areas: SimilarArea[];
};

/** The few areas of its kind most like an area, most alike first. */
export async function similarAreas(
	code: string,
	geography: PlaceGeography,
	count = 5,
): Promise<SimilarAreas | null> {
	let table = tables.get(geography);
	if (!table) {
		table = buildTable(geography);
		tables.set(geography, table);
	}
	const built = await table;
	const own = built?.areas.get(code);
	if (!built || !own) return null;
	const needed = Math.max(2, Math.ceil(own.at.size * MIN_SHARED));
	const ranked: (SimilarArea & { distance: number })[] = [];
	for (const [other, entry] of built.areas) {
		if (other === code) continue;
		let total = 0;
		let shared = 0;
		for (const [measure, at] of own.at) {
			const theirs = entry.at.get(measure);
			if (theirs === undefined) continue;
			total += Math.abs(theirs - at);
			shared += 1;
		}
		if (shared >= needed)
			ranked.push({
				code: other,
				name: entry.name,
				distance: total / shared,
			});
	}
	ranked.sort((a, b) => a.distance - b.distance);
	return {
		measures: [...own.at.keys()]
			.sort((a, b) => a - b)
			.map((index) => built.measures[index]!.label),
		areas: ranked.slice(0, count).map(({ code, name }) => ({ code, name })),
	};
}
