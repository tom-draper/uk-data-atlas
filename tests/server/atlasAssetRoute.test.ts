import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAtlasLookupHashes } from "@/lib/data/atlasLookupHashes.server";
import { GET as page } from "@/app/data/atlas-pages/[file]/route";
import { GET as lookup } from "@/app/data/atlas-lookups/[...path]/route";
import { buildAtlasAssets as stageAtlasAssets } from "@/pipeline/src/atlas/buildAtlasAssets";
import { assembleAtlas } from "@/pipeline/src/atlas/assembleAtlas";
import { readAtlasAssetText } from "@uk-data-atlas/atlas-db";
import { readAtlasPayload } from "@uk-data-atlas/catalogue/node";
import { websiteAssetsFixture } from "@/tests/fixtures/websiteAssets";

const buildAtlasAssets = (root: string) => {
	stageAtlasAssets(root, {});
	assembleAtlas(root, { crosswalkWeights: false });
};

let fixture: ReturnType<typeof websiteAssetsFixture>;
const request = (file = "places-index.json", headers: HeadersInit = {}) =>
	page(
		new Request("http://localhost/data/atlas-pages/" + file, { headers }),
		{ params: Promise.resolve({ file }) },
	);
beforeEach(() => {
	fixture = websiteAssetsFixture({
		"places-index": { value: 42 },
		obsolete: { value: 1 },
	});
	vi.spyOn(process, "cwd").mockReturnValue(fixture.root);
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(fixture.root, { recursive: true, force: true });
});

describe("SQLite website assets", () => {
	it("serves exact page and lookup payloads without public copies or API files", async () => {
		rmSync(join(fixture.root, "data/build/atlas-assets"), {
			recursive: true,
		});
		expect(existsSync(join(fixture.root, "public/data/atlas-pages"))).toBe(
			false,
		);
		const response = await request();
		expect(response.status).toBe(200);
		expect(await response.text()).toBe('{"value":42}');
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=0, must-revalidate",
		);
		const mapping = await lookup(new Request("http://localhost"), {
			params: Promise.resolve({ path: ["boundary-mappings.json"] }),
		});
		expect(await mapping.json()).toEqual({
			lookup: "boundary-mappings.json",
		});
	});
	it.each(["gzip", "br, gzip;q=0.5", "*", "*;q=1, gzip;q=0"])(
		"serves plain JSON for Accept-Encoding %s",
		async (encoding) => {
			const response = await request(undefined, {
				"Accept-Encoding": encoding,
			});
			// Next.js strips Content-Encoding from route responses, so the
			// body must never be sent compressed.
			expect(response.headers.get("Content-Encoding")).toBeNull();
			expect(await response.json()).toEqual({ value: 42 });
		},
	);
	it("revalidates unchanged content without a response body", async () => {
		const initial = await request();
		const etag = initial.headers.get("ETag")!;
		const response = await request(undefined, {
			"If-None-Match": `"other", ${etag}`,
		});
		expect(response.status).toBe(304);
		expect(await response.text()).toBe("");
		expect(response.headers.get("Vary")).toBe("Accept-Encoding");
	});
	it.each([
		"missing.json",
		"../secret.json",
		"places-index",
		"places-index.json.gz",
	])("returns an uncached 404 for %s", async (file) => {
		const response = await request(file);
		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
	});
	it("lets browsers keep a lookup asked for by its content hash", async () => {
		const get = (...path: string[]) =>
			lookup(new Request("http://localhost"), {
				params: Promise.resolve({ path }),
			});
		const hash = readAtlasLookupHashes(fixture.root)["boundary-mappings"]!;
		const response = await get(hash, "boundary-mappings.json");
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=31536000, immutable",
		);
		expect(
			createHash("sha256")
				.update(await response.text())
				.digest("hex"),
		).toBe(hash);
		expect(
			(await get("boundary-mappings.json")).headers.get("Cache-Control"),
		).toBe("public, max-age=0, must-revalidate");
		for (const path of [
			["0".repeat(64), "boundary-mappings.json"],
			[hash, "area-lineage.json"],
			["x", hash, "boundary-mappings.json"],
		]) {
			const missing = await get(...path);
			expect(missing.status).toBe(404);
			expect(missing.headers.get("Cache-Control")).toBe("no-store");
		}
	});
	it("stages assets without changing the database", () => {
		const path = join(fixture.root, "data/build/atlas.sqlite");
		const before = readFileSync(path);
		stageAtlasAssets(fixture.root, {});
		expect(readFileSync(path)).toEqual(before);
		expect(
			existsSync(join(fixture.root, "data/build/website-assets.sqlite")),
		).toBe(true);
	});
	it("ships planner statistics with atlas.sqlite", () => {
		const database = new DatabaseSync(
			join(fixture.root, "data/build/atlas.sqlite"),
			{ readOnly: true },
		);
		try {
			expect(
				database
					.prepare(
						"SELECT name FROM sqlite_schema WHERE name = 'sqlite_stat1'",
					)
					.all(),
			).toHaveLength(1);
		} finally {
			database.close();
		}
	});
	it("keeps the assets out of atlas.sqlite", () => {
		const database = new DatabaseSync(
			join(fixture.root, "data/build/atlas.sqlite"),
			{ readOnly: true },
		);
		try {
			expect(
				database
					.prepare(
						"SELECT name FROM sqlite_schema WHERE name LIKE 'website_asset%'",
					)
					.all(),
			).toEqual([]);
		} finally {
			database.close();
		}
	});
	it("fails with the build command when the assets file is missing", () => {
		rmSync(join(fixture.root, "data/build/website-assets.sqlite"));
		expect(() =>
			readAtlasAssetText(fixture.root, "pages", "places-index"),
		).toThrow(/Missing website assets database.*website-lookups/);
	});
	it("retains the same asset contents on an identical import", () => {
		const before = readAtlasAssetText(
			fixture.root,
			"pages",
			"places-index",
		);
		buildAtlasAssets(fixture.root);
		expect(readAtlasAssetText(fixture.root, "pages", "places-index")).toBe(
			before,
		);
	});
	it("replaces removed assets and preserves other database tables", () => {
		fixture.write("pages", {
			"docs-catalogue": {},
			"place-facts": {},
			"places-index": { value: 43 },
			"ward-areas": {},
		});
		buildAtlasAssets(fixture.root);
		expect(readAtlasAssetText(fixture.root, "pages", "places-index")).toBe(
			'{"value":43}',
		);
		expect(() =>
			readAtlasAssetText(fixture.root, "pages", "obsolete"),
		).toThrow("Missing");
		const atlas = new DatabaseSync(
			join(fixture.root, "data/build/atlas.sqlite"),
			{ readOnly: true },
		);
		const assets = new DatabaseSync(
			join(fixture.root, "data/build/website-assets.sqlite"),
			{ readOnly: true },
		);
		try {
			// The retired name is gone, so only the stored table remains.
			expect(
				assets
					.prepare(
						"SELECT count(*) AS n FROM sqlite_schema WHERE name = 'website_assets'",
					)
					.get(),
			).toEqual({ n: 0 });
			expect(readAtlasPayload(fixture.root, "fixture")).toBe("preserved");
		} finally {
			atlas.close();
			assets.close();
		}
	});
	it("validates every input before replacing data or removing old copies", () => {
		const path = join(
			fixture.root,
			"data/build/atlas-assets/atlas-pages/places-index.json.gz",
		);
		writeFileSync(path, "corrupt gzip");
		const legacy = join(fixture.root, "public/data/precompiled");
		mkdirSync(legacy, { recursive: true });
		writeFileSync(join(legacy, "old.json"), "{}");
		expect(() => buildAtlasAssets(fixture.root)).toThrow();
		expect(readAtlasAssetText(fixture.root, "pages", "places-index")).toBe(
			'{"value":42}',
		);
		expect(readFileSync(join(legacy, "old.json"), "utf8")).toBe("{}");
	});
	it("cleans legacy copies after successful import", () => {
		for (const directory of ["atlas-pages", "atlas-lookups", "precompiled"])
			mkdirSync(join(fixture.root, "public/data", directory), {
				recursive: true,
			});
		buildAtlasAssets(fixture.root);
		for (const directory of ["atlas-pages", "atlas-lookups", "precompiled"])
			expect(
				existsSync(join(fixture.root, "public/data", directory)),
			).toBe(false);
	});
});
