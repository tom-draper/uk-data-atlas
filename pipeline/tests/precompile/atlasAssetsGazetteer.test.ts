import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, expect, test, vi } from "vitest";

const fixture = await vi.hoisted(async () => {
	const { mkdtempSync } = await import("node:fs");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const root = mkdtempSync(join(tmpdir(), "atlas-assets-gazetteer-"));
	return {
		root,
		properties: join(root, "data/build/boundary-properties"),
		apiGazetteer: join(
			root,
			"data/build/artifacts/source-data/gazetteer.core.json",
		),
		output: join(root, "public/data/datasets"),
	};
});

vi.mock("../../src/precompile/paths.ts", () => ({
	ROOT: fixture.root,
	BOUNDARY_PROPERTIES: fixture.properties,
}));
vi.mock("@uk-data-atlas/geography", async (importOriginal) => ({
	...(await importOriginal<typeof import("@uk-data-atlas/geography")>()),
	parseBoundaryWardToLad: () => ({}),
	parseParishLadMappings: () => ({}),
}));
vi.mock("../../src/gazetteer/matchIndex.ts", () => ({
	loadMatchIndex: vi.fn(async () => ({})),
}));
vi.mock("../../src/atlas/atlasLookups", () => ({
	readAtlasLookup: () => "{}",
}));
vi.mock("../../src/precompile/websiteOutput.ts", async () => {
	const { mkdirSync, writeFileSync } = await import("node:fs");
	const { join } = await import("node:path");
	return {
		OUT_DIR: fixture.output,
		outputMatches: async () => true,
		out: async (name: string, data: unknown) => {
			mkdirSync(fixture.output, { recursive: true });
			const json = JSON.stringify(data);
			writeFileSync(join(fixture.output, `${name}.json`), json);
			return { bytes: json.length, sha256: "output" };
		},
	};
});

import { loadMatchIndex } from "../../src/gazetteer/matchIndex.ts";
import { compileAtlasAssets } from "../../src/precompile/atlasAssets.ts";

afterAll(() => rmSync(fixture.root, { recursive: true, force: true }));

const writeApiGazetteer = (places: unknown[]) => {
	mkdirSync(dirname(fixture.apiGazetteer), { recursive: true });
	writeFileSync(fixture.apiGazetteer, JSON.stringify({ places }));
};

test("the website publishes the gazetteer the API built", async () => {
	mkdirSync(join(fixture.properties, "boundaries"), { recursive: true });
	writeApiGazetteer([{ code: "E09000033" }]);
	const context = {
		canReuse: false,
		existingManifest: {},
		datasetFingerprints: {},
		existingDatasets: new Map(),
		sourceRelease: undefined,
	};
	const first = await compileAtlasAssets(context);
	const gazetteer = await first.gazetteerCore;
	const matchIndex = await first.matchIndex;
	expect(
		JSON.parse(
			readFileSync(join(fixture.output, "gazetteer.core.json"), "utf8"),
		),
	).toEqual({ places: [{ code: "E09000033" }] });
	const existingManifest = {
		artifacts: {
			atlasAssets: {
				inputs: first.recordedBoundaryInputs,
				gazetteerInputs: first.recordedGazetteerInputs,
				outputs: { gazetteerCore: gazetteer.compiled, matchIndex },
			},
		},
	};
	await (
		await compileAtlasAssets({
			...context,
			canReuse: true,
			existingManifest,
		})
	).gazetteerCore;
	expect(loadMatchIndex).toHaveBeenCalledTimes(1);

	writeApiGazetteer([{ code: "E09000033" }, { code: "E09000001" }]);
	const changed = await (
		await compileAtlasAssets({
			...context,
			canReuse: true,
			existingManifest,
		})
	).gazetteerCore;
	expect(changed.data).toEqual({
		places: [{ code: "E09000033" }, { code: "E09000001" }],
	});
	expect(loadMatchIndex).toHaveBeenCalledTimes(2);
});
