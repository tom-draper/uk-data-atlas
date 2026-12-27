import { describe, expect, it } from "vitest";
import {
	buildModuleManifests,
	compressedBuild,
	type ModuleBuild,
} from "@uk-data-atlas/datasets/registry";
import {
	formatBytes,
	licenceInputOf,
	planDist,
	type DistFacts,
	type SourceFact,
} from "../../scripts/dist-modules.mjs";

/**
 * The dist files are a pure function of the registry and the facts read from
 * `data/source` (docs/data-organisation.md, task 12). These tests use made-up
 * facts so they run without the raw sources.
 */

const fact = (licenceName: string, tag: string): SourceFact => ({
	title: `Source ${tag}`,
	publisher: `Publisher ${tag}`,
	sourceUrl: `https://example.org/${tag}`,
	licenceName,
	attribution: [`Contains data from Publisher ${tag}.`],
});

const OGL = "Open Government Licence v3.0";

const CC_BY = "Creative Commons Attribution 4.0";

/**
 * One OGL fact per dataset. The local elections also have a CC BY 4.0 source,
 * as Democracy Club's 2016 to 2019 results do.
 */
const facts = (): DistFacts => {
	const ids = buildModuleManifests({ datasets: () => [] }).flatMap(
		({ datasets }) => datasets.map(({ id }) => id),
	);
	return {
		datasets: Object.fromEntries(
			ids.map((id) => [
				id,
				id === "local-election"
					? [fact(OGL, `${id}-open`), fact(CC_BY, id)]
					: [fact(OGL, id)],
			]),
		),
		foundation: {
			core: [fact(OGL, "core")],
			boundaries: [fact(OGL, "boundaries")],
			postcodes: [fact(OGL, "postcodes")],
			"crosswalk-checks": [fact(OGL, "core"), fact(OGL, "boundaries")],
		},
	};
};

describe("planDist", () => {
	const plan = planDist(facts(), "test");

	it("writes the same bytes for the same inputs", () => {
		expect([...planDist(facts(), "test")]).toEqual([...plan]);
	});

	it("writes a README and a manifest for every module", () => {
		const manifests = buildModuleManifests(licenceInputOf(facts()));
		for (const { id } of manifests) {
			expect(plan.has(`${id}/README.md`)).toBe(true);
			expect(plan.has(`sqlite/atlas-${id}.manifest.json`)).toBe(true);
		}
		for (const path of [
			"README.md",
			"catalogue.json",
			"licences.json",
			"CHANGELOG.md",
		])
			expect(plan.has(path)).toBe(true);
	});

	it("lists every dataset exactly once in the catalogue", () => {
		const catalogue = JSON.parse(plan.get("catalogue.json")!);
		const ids: string[] = catalogue.datasets.map(
			(d: { id: string }) => d.id,
		);
		expect(ids.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.sort()).toEqual(Object.keys(facts().datasets).sort());
		const local = catalogue.datasets.find(
			(d: { id: string }) => d.id === "local-election",
		);
		expect(local.module).toBe("politics");
		expect(local.addOns).toEqual([]);
	});

	it("records no sizes or checksums before the databases exist", () => {
		for (const [path, text] of plan)
			if (path.endsWith(".manifest.json")) {
				const manifest = JSON.parse(text);
				expect(manifest.build).toEqual({
					status: "not-built",
					bytes: null,
					files: null,
				});
			}
		expect(plan.get("politics/README.md")).toContain("Not built yet");
	});

	it("keeps share-alike out of politics", () => {
		const licences = JSON.parse(plan.get("licences.json")!);
		expect(licences.conflicts).toEqual([]);
		const politics = plan.get("politics/README.md")!;
		expect(politics).not.toContain("Licence conflict");
		expect(politics).not.toContain("cc-by-sa-3.0");
		expect(politics).not.toContain("**Add-ons.**");
	});

	it("uses no em dashes", () => {
		for (const [path, text] of plan)
			expect(text.includes("—"), path).toBe(false);
	});

	it("matches the recorded README of a module", () => {
		expect(plan.get("transport/README.md")).toMatchSnapshot();
	});
});

describe("planDist with built modules", () => {
	const builds = {
		transport: {
			status: "built",
			bytes: 2048,
			files: [
				{
					path: "sqlite/atlas-transport.sqlite",
					format: "sqlite",
					bytes: 2048,
					sha256: "a".repeat(64),
				},
				{
					path: "transport/parquet/observation.parquet",
					format: "parquet",
					bytes: 900,
					sha256: "b".repeat(64),
				},
			],
			rows: { observation: 12345, series: 0 },
		},
	} as const;
	const plan = planDist(facts(), "test", builds as never);

	it("records the size, checksums and rows in the manifest", () => {
		const manifest = JSON.parse(
			plan.get("sqlite/atlas-transport.manifest.json")!,
		);
		expect(manifest.build.status).toBe("built");
		expect(manifest.build.bytes).toBe(2048);
		expect(manifest.build.files[0].sha256).toBe("a".repeat(64));
		expect(manifest.build.rows.observation).toBe(12345);
	});

	it("describes the files, rows and assembler in the module README", () => {
		const readme = plan.get("transport/README.md")!;
		expect(readme).toContain("a".repeat(64));
		expect(readme).toContain("12,345");
		expect(readme).toContain("pnpm data:assemble");
		expect(readme).not.toContain("Not built yet");
		expect(plan.get("politics/README.md")).toContain("Not built yet");
	});

	it("writes DuckDB views for the Parquet files that exist", () => {
		const views = plan.get("duckdb-views.sql")!;
		expect(views).toContain("transport/parquet/observation.parquet");
		expect(planDist(facts(), "test").has("duckdb-views.sql")).toBe(false);
	});

	it("uses no em dashes", () => {
		for (const [path, text] of plan)
			expect(text.includes("—"), path).toBe(false);
	});

	it("lists a compressed database under its download name and size", () => {
		const sha256 = "c".repeat(64);
		const packed = planDist(facts(), "test", {
			transport: compressedBuild(builds.transport as ModuleBuild, {
				["a".repeat(64)]: { bytes: 512, sha256 },
			}),
		});
		const manifest = JSON.parse(
			packed.get("sqlite/atlas-transport.manifest.json")!,
		);
		expect(manifest.build.bytes).toBe(2048);
		expect(manifest.build.files).toEqual([
			{
				path: "sqlite/atlas-transport.sqlite.zst",
				format: "sqlite",
				bytes: 512,
				sha256,
				unpacked: { bytes: 2048, sha256: "a".repeat(64) },
			},
			builds.transport.files[1],
		]);
		const { modules } = JSON.parse(packed.get("catalogue.json")!);
		expect(
			modules.find(({ id }: { id: string }) => id === "transport")
				.database,
		).toEqual({
			path: "sqlite/atlas-transport.sqlite.zst",
			status: "built",
			bytes: 512,
			unpackedBytes: 2048,
		});
		const readme = packed.get("transport/README.md")!;
		expect(readme).toContain("512 B download, 2.0 KB once unpacked");
		expect(readme).toContain("zstd -d sqlite/atlas-transport.sqlite.zst");
		expect(packed.get("README.md")).toContain(
			"`sqlite/atlas-transport.sqlite.zst` (512 B, 2.0 KB unpacked)",
		);
		for (const [path, text] of packed)
			expect(text.includes("—"), path).toBe(false);
	});

	it("formats sizes", () => {
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(1536)).toBe("1.5 KB");
		expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
	});
});
