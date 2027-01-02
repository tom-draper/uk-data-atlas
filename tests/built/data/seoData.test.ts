import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	MAP_FIGURES_PATH,
	readFigureInputs,
	serialiseMapFigures,
} from "@/scripts/map-figures";
import {
	RANKING_PAGES_PATH,
	RANKINGS_DIR,
	serialiseRankings,
} from "@/scripts/map-rankings";
import {
	RELATIONSHIPS_PATH,
	serialiseRelationships,
} from "@/scripts/relationships";

describe("map page data; run node --import tsx scripts/build-seo-data.mts if stale", () => {
	it("figures match the local datasets", async () => {
		const compiled = await readFile(MAP_FIGURES_PATH, "utf8");
		expect(serialiseMapFigures(await readFigureInputs())).toBe(compiled);
	}, 60_000);

	it("rankings match the local datasets", async () => {
		const { files: expected, pages } = await serialiseRankings();
		// The website build adds compressed copies beside each file.
		const files = (await readdir(RANKINGS_DIR))
			.filter((file) => file.endsWith(".json"))
			.sort();
		expect(files).toEqual(
			[...expected.keys()].map((slug) => `${slug}.json`).sort(),
		);
		for (const [slug, contents] of expected)
			expect(
				await readFile(join(RANKINGS_DIR, `${slug}.json`), "utf8"),
				slug,
			).toBe(contents);
		expect(await readFile(RANKING_PAGES_PATH, "utf8")).toBe(pages);
	}, 120_000);

	it("relationships match the local datasets", async () => {
		const compiled = await readFile(RELATIONSHIPS_PATH, "utf8");
		expect(await serialiseRelationships()).toBe(compiled);
	}, 60_000);
});
