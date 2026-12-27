import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hash = "a".repeat(64);
const hashed = `/data/atlas-lookups/${hash}/area-lineage.json`;
const current = "/data/atlas-lookups/area-lineage.json?v=v1";

beforeEach(() => {
	vi.stubEnv("NODE_ENV", "production");
	vi.stubEnv("NEXT_PUBLIC_DATA_VERSION", "v1");
	vi.stubEnv(
		"NEXT_PUBLIC_ATLAS_LOOKUP_HASHES",
		JSON.stringify({ "area-lineage": hash }),
	);
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.resetModules();
});

const respond = (statuses: Record<string, number>) => {
	const fetched = vi.fn(
		async (url: string) =>
			new Response(null, { status: statuses[url] ?? 500 }),
	);
	vi.stubGlobal("fetch", fetched);
	return fetched;
};

describe("atlas lookup URLs", () => {
	it("name the content the website was built with", async () => {
		const { atlasLookupUrl } = await import("@/lib/data/atlasData");
		expect(atlasLookupUrl("area-lineage")).toBe(hashed);
		expect(atlasLookupUrl("unlisted")).toBe(
			"/data/atlas-lookups/unlisted.json?v=v1",
		);
	});

	it("leave the hash out in development", async () => {
		vi.stubEnv("NODE_ENV", "development");
		const { atlasLookupUrl } = await import("@/lib/data/atlasData");
		expect(atlasLookupUrl("area-lineage")).toBe(
			"/data/atlas-lookups/area-lineage.json",
		);
	});

	it("fetch once while the hash is served", async () => {
		const fetched = respond({ [hashed]: 200 });
		const { fetchAtlasLookup } = await import("@/lib/data/atlasData");
		expect((await fetchAtlasLookup("area-lineage")).status).toBe(200);
		expect(fetched.mock.calls).toEqual([[hashed]]);
	});

	it("fall back to the current lookup once the hash is retired", async () => {
		const fetched = respond({ [hashed]: 404, [current]: 200 });
		const { fetchAtlasLookup } = await import("@/lib/data/atlasData");
		expect((await fetchAtlasLookup("area-lineage")).status).toBe(200);
		expect(fetched.mock.calls).toEqual([[hashed], [current]]);
	});

	it("do not retry other failures", async () => {
		const fetched = respond({ [hashed]: 503 });
		const { fetchAtlasLookup } = await import("@/lib/data/atlasData");
		expect((await fetchAtlasLookup("area-lineage")).status).toBe(503);
		expect(fetched).toHaveBeenCalledTimes(1);
	});
});
