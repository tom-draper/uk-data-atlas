import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, test, vi } from "vitest";
import { configDirectory } from "@uk-data-atlas/atlas-db";
import { readGeometrySourceLookup } from "@uk-data-atlas/geometry";
import { readStoredText, sha256 } from "@uk-data-atlas/artifacts";
import {
	compileCrosswalks,
	type CrosswalkArtifact,
	type PropertyCrosswalkArtifact,
} from "../../src/relationships/crosswalkCompiler";
import { buildCrosswalkInventory } from "../../src/relationships/buildCrosswalkInventory";
import { readCompiledAreaLookup } from "../../src/relationships/crosswalkBuildInputs";
import { withCurrentAreas } from "../../src/relationships/currentCrosswalkAreas";
import { crosswalkWorkerFixture } from "../helpers/crosswalkWorkerFixture";

type Fixture = ReturnType<typeof crosswalkWorkerFixture>;
let f: Fixture;

const adaptersOf = ({ area, population }: Fixture) => {
	const { minimumCoverage: _coverage, ...rest } = area;
	const weighting = { status: "not-applicable" };
	return [
		area,
		population,
		{
			...rest,
			id: "containment",
			method: "geometric-containment",
			relationshipPurpose: "membership",
			weighting,
		},
		{ ...rest, id: "best", method: "best-fit", weighting },
		{
			...rest,
			id: "continuity",
			method: "extent-continuity",
			relationshipPurpose: "identity",
			to: { ...area.from, boundaryRelease: "2" },
			weighting,
		},
	] as Parameters<typeof compileCrosswalks>[1];
};

const pathOf = (id: string) =>
	join(f.outputDirectory, "crosswalks", `${id}.json`);
const stored = (id: string) =>
	JSON.parse(readStoredText(pathOf(id))) as CrosswalkArtifact;
const compiled = () => [
	...compileCrosswalks(
		f.root,
		adaptersOf(f),
		readCompiledAreaLookup(f.outputDirectory).areaLookup,
		f.geometrySources,
	),
];

/** A second ward release, for extent continuity to compare with the first. */
const addSecondWards = () => {
	const add = (file: string, edit: (parsed: any) => void, to = file) => {
		const parsed = JSON.parse(
			readFileSync(join(f.outputDirectory, file), "utf8"),
		);
		edit(parsed);
		writeFileSync(join(f.outputDirectory, to), JSON.stringify(parsed));
	};
	add(
		"ward.json",
		(release) => {
			release.boundaryRelease = "2";
			release.contentHash = "sha256:ward-2";
		},
		"ward-2.json",
	);
	add("area-inventory.json", ({ releases }) =>
		releases.push({
			...releases[0],
			id: "2",
			artifact: "ward-2.json",
			contentHash: "sha256:ward-2",
		}),
	);
	add("geometry-sources.json", ({ releases }) => {
		releases.push({ ...releases[0], id: "ward/2" });
		// A build reuses a crosswalk only for geometry it can identify.
		for (const release of releases)
			release.inputHash = sha256(
				readFileSync(
					join(f.root, "data/source", release.input),
					"utf8",
				),
			);
	});
	f.geometrySources = readGeometrySourceLookup(f.root);
};

/** Republish a release's areas as the area build does, with a new hash. */
const setAreas = (
	geography: string,
	areas: Array<{ code: string; name: string }>,
) => {
	const contentHash = sha256(JSON.stringify(areas));
	const releasePath = join(f.outputDirectory, `${geography}.json`);
	const release = JSON.parse(readFileSync(releasePath, "utf8"));
	writeFileSync(
		releasePath,
		JSON.stringify({ ...release, contentHash, areas }),
	);
	const inventoryPath = join(f.outputDirectory, "area-inventory.json");
	const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
	for (const entry of inventory.releases)
		if (entry.artifact === `${geography}.json`)
			entry.contentHash = contentHash;
	writeFileSync(inventoryPath, JSON.stringify(inventory));
};

/** The crosswalks a build compiled rather than reused. */
const build = async () => {
	const log = vi.spyOn(console, "log").mockImplementation(() => {});
	const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	try {
		await buildCrosswalkInventory(f.root);
		const output = [...log.mock.calls, ...write.mock.calls]
			.map(([line]) => String(line))
			.join("\n");
		assert.match(output, /Reusing/);
		return [...output.matchAll(/Compiled (\S+) \(/g)].map(([, id]) => id);
	} finally {
		log.mockRestore();
		write.mockRestore();
	}
};

beforeEach(() => {
	f = crosswalkWorkerFixture();
	addSecondWards();
	vi.stubEnv("CROSSWALK_WORKERS", "1");
	vi.stubEnv("DATA_BUILD_NO_CACHE", undefined);
	mkdirSync(configDirectory(f.root), { recursive: true });
	writeFileSync(
		join(configDirectory(f.root), "crosswalk-adapters.json"),
		JSON.stringify({ schemaVersion: 1, crosswalks: adaptersOf(f) }),
	);
});
afterEach(() => {
	vi.unstubAllEnvs();
	f.cleanup();
});

test("a renamed area reaches every reused crosswalk without a compile", async () => {
	assert.equal((await build()).length, adaptersOf(f).length);
	setAreas("ward", [{ code: "S", name: "Renamed S" }]);
	setAreas("localAuthority", [{ code: "T", name: "Renamed T" }]);
	assert.deepEqual(await build(), []);
	for (const artifact of compiled()) {
		// Compared as text: the hash covers the order of keys too.
		assert.equal(
			JSON.stringify(stored(artifact.id)),
			JSON.stringify(artifact),
		);
		assert.deepEqual(artifact.records[0]!.source.labels, ["Renamed S"]);
	}
	// The renamed files are themselves reusable, population overlap included.
	assert.deepEqual(await build(), []);
});

test("crosswalks whose names are current are reused untouched", async () => {
	await build();
	const written = () =>
		adaptersOf(f).map(({ id }) => statSync(`${pathOf(id)}.gz`).ino);
	const before = written();
	assert.deepEqual(await build(), []);
	assert.deepEqual(written(), before);
});

test("a release that gains an area has its crosswalks compiled again", async () => {
	await build();
	setAreas("ward", [
		{ code: "S", name: "Area S" },
		{ code: "S2", name: "Area S2" },
	]);
	assert.deepEqual(
		(await build()).sort(),
		adaptersOf(f)
			.map(({ id }) => id)
			.sort(),
	);
});

test("only a corrected target's name can make a clean containment stale", () => {
	const artifact = {
		method: "clean-containment",
		from: { geography: "ward", boundaryRelease: "1" },
		to: { geography: "localAuthority", boundaryRelease: "1" },
		provenance: { corrections: [{ sourceCode: "S" }] },
		validation: {
			endpoints: {
				from: { status: "verified", availableAreaCount: 1 },
				to: { status: "verified", availableAreaCount: 1 },
			},
		},
		records: [
			{
				source: { code: "S", labels: ["Published S"] },
				targets: [{ code: "T", labels: ["Area T"] }],
			},
		],
	} as unknown as PropertyCrosswalkArtifact;
	const lookup = () => readCompiledAreaLookup(f.outputDirectory).areaLookup;
	assert.equal(withCurrentAreas(artifact, lookup()), artifact);
	setAreas("localAuthority", [{ code: "T", name: "Renamed T" }]);
	assert.equal(withCurrentAreas(artifact, lookup()), undefined);
	const uncorrected = { ...artifact, provenance: {} } as typeof artifact;
	assert.equal(withCurrentAreas(uncorrected, lookup()), uncorrected);
});
