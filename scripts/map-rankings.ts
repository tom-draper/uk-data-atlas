import { readAtlasPayload } from "@uk-data-atlas/catalogue/node";
import { join } from "node:path";
import { ATLAS_LOCATIONS } from "../lib/atlas/pages";
import { decodeCompactPayload } from "@uk-data-atlas/catalogue/compactPayload";
import {
	areasWithin,
	compileRanking,
	hasRankingPage,
	RANKED_MAPS,
	rankedPeriods,
	rankingKey,
	rankingSource,
} from "../lib/atlas/rankings";
import type { Editions } from "../lib/atlas/rankingRecipes";
import { withShapes } from "../lib/atlas/rankingShapes";
import { readAtlasPage } from "../lib/data/atlasPages";
import { readAtlasLookup } from "./atlas-lookups";
import { rankingBoundaries } from "./ranking-boundaries";

const DATASETS = join(process.cwd(), "public", "data", "datasets");
export const RANKINGS_DIR = join(DATASETS, "rankings");
export const RANKING_PAGES_PATH = join(DATASETS, "ranking-pages.json");

async function readEditions(file: string): Promise<Editions> {
	return decodeCompactPayload(
		JSON.parse(readAtlasPayload(process.cwd(), `dataset:${file}`)),
	) as Editions;
}

/** Each ward's area in km², from the /places profiles. */
async function readWardAreas(): Promise<Record<string, number>> {
	return readAtlasPage<Record<string, number>>("ward-areas");
}

/** Inputs that are not compiled datasets, by the name a recipe asks for. */
const SPECIAL_INPUTS: Readonly<Record<string, () => Promise<unknown>>> = {
	"ward-areas": readWardAreas,
	"ward-lad": async () =>
		(
			JSON.parse(
				readAtlasLookup(process.cwd(), "boundary-mappings.json"),
			) as { wardToLad: Record<string, string> }
		).wardToLad,
	"constituency-lad-overlaps": async () =>
		JSON.parse(
			readAtlasLookup(process.cwd(), "constituency-lad-overlaps.json"),
		),
};

/**
 * Each ranked map's file contents, by map slug, and the index of which
 * places have a ranking page for which map, with how many areas each ranks.
 */
export async function serialiseRankings(): Promise<{
	files: Map<string, string>;
	pages: string;
}> {
	const files = new Map<string, string>();
	const pages: Record<string, Record<string, number>> = {};
	const inputs = new Map<string, Promise<unknown>>();
	const boundaries = rankingBoundaries();
	const input = (name: string) => {
		let read = inputs.get(name);
		if (!read) {
			read = (SPECIAL_INPUTS[name] ?? (() => readEditions(name)))();
			inputs.set(name, read);
		}
		return read;
	};
	for (const map of RANKED_MAPS) {
		const source = rankingSource(map)!;
		const extra = Object.fromEntries(
			await Promise.all(
				source.inputs.map(
					async (name) => [name, await input(name)] as const,
				),
			),
		);
		const editions = await readEditions(source.file);
		for (const period of rankedPeriods(map)) {
			const ranking = compileRanking(map, editions, extra, period);
			if (!ranking) continue;
			const places = ATLAS_LOCATIONS.filter((location) =>
				hasRankingPage(ranking, map, location),
			);
			if (places.length === 0) continue;
			const key = rankingKey(map, period);
			const drawn = withShapes(
				ranking,
				await boundaries(ranking.level),
				period,
			);
			files.set(key, `${JSON.stringify(drawn)}\n`);
			pages[key] = Object.fromEntries(
				places.map((location) => [
					location.slug,
					areasWithin(ranking, location).length,
				]),
			);
		}
	}
	return { files, pages: `${JSON.stringify(pages, null, "\t")}\n` };
}
