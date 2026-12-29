import { parseBoundaryResources } from "@uk-data-atlas/areas";
import {
	BOUNDARY_CATALOG,
	type BoundaryType,
	getFeatureProp,
	propertiesAsset,
} from "@uk-data-atlas/datasets";
import { featureIds } from "@uk-data-atlas/geometry/tiles/featureIds";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RankingLevel } from "../lib/atlas/rankingRecipes";
import type { RankingBoundary } from "../lib/atlas/rankingShapes";

const PUBLIC = join(process.cwd(), "public");

const LEVEL_BOUNDARIES: Readonly<Record<RankingLevel, BoundaryType>> = {
	localAuthority: "localAuthority",
	countyAndUnitaryAuthority: "countyAndUnitaryAuthority",
	ward: "ward",
	division: "countyElectoralDivision",
	constituency: "constituency",
	itl3: "itl3",
	icb: "integratedCareBoard",
};

/** Northern Ireland, which counted the EU referendum as one area. */
const NORTHERN_IRELAND = "N92000002";

const readJson = async (path: string): Promise<unknown> =>
	JSON.parse(await readFile(join(PUBLIC, path), "utf8"));

/** Each level's boundary releases, read once, for drawing its rankings. */
export function rankingBoundaries() {
	const manifest = readJson("data/boundaries/tiles.json").then(
		parseBoundaryResources,
	);
	const releasesOf = async (
		type: BoundaryType,
		wanted: (code: string) => boolean = () => true,
	): Promise<RankingBoundary[]> => {
		const { releases, minZoom, maxZoom } = await manifest;
		const boundaries: RankingBoundary[] = [];
		for (const release of BOUNDARY_CATALOG[type].releases) {
			const resource = releases[`${type}/${release.id}`];
			if (!release.asset || !resource) continue;
			const { features } = (await readJson(
				propertiesAsset(release.asset),
			)) as { features: Parameters<typeof getFeatureProp>[0][] };
			const codes = features.flatMap((feature) => {
				const code = getFeatureProp(feature, release.codeKey);
				return typeof code === "string" ? [code] : [];
			});
			// Ids number every area of the release, so they come before the choice.
			const ids = [...featureIds([...new Set(codes)])];
			boundaries.push({
				year: release.year,
				tiles: { href: resource.href, minZoom, maxZoom },
				ids: new Map(ids.filter(([code]) => wanted(code))),
			});
		}
		return boundaries;
	};
	const levels = new Map<RankingLevel, Promise<RankingBoundary[]>>();
	return (level: RankingLevel) => {
		let read = levels.get(level);
		if (!read) {
			read = Promise.all([
				releasesOf(LEVEL_BOUNDARIES[level]),
				level === "localAuthority"
					? releasesOf("country", (code) => code === NORTHERN_IRELAND)
					: [],
			]).then((lists) => lists.flat());
			levels.set(level, read);
		}
		return read;
	};
}
