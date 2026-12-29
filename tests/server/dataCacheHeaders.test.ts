import { describe, expect, it, vi } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import nextConfig from "@/next.config";

/** The Cache-Control next.config sets on a path in production, if any. */
async function configuredCacheControl(path: string) {
	vi.stubEnv("NODE_ENV", "production");
	try {
		const rules = (await nextConfig.headers?.()) ?? [];
		let value: string | undefined;
		for (const rule of rules)
			if (getPathMatch(rule.source)(path))
				for (const header of rule.headers)
					if (header.key === "Cache-Control") value = header.value;
		return value;
	} finally {
		vi.unstubAllEnvs();
	}
}

describe("data cache headers", () => {
	it("pin versioned data files", async () => {
		expect(
			await configuredCacheControl("/data/datasets/road-safety.json"),
		).toBe("public, max-age=31536000, immutable");
	});

	// These routes are not versioned and set their own caching, which a
	// configured header would override.
	it.each([
		"/data/measures/population",
		"/data/converted/general-health",
		"/data/rankings/england/brexit",
		"/data/rankings/england/brexit/areas",
		"/data/catalogue/abc/output.json",
		"/data/atlas-pages/england.json",
		"/data/atlas-lookups/england.json",
		"/data/atlas-lookups/abc/england.json",
	])("leave %s to its route", async (path) => {
		expect(await configuredCacheControl(path)).toBeUndefined();
	});
});
