import { beforeEach, expect, it, vi } from "vitest";

const readAtlasAssetText = vi.fn((_root: string, _kind: string, id: string) =>
	JSON.stringify({ id, padding: "x".repeat(10 * 1024 * 1024) }),
);
vi.mock("@uk-data-atlas/atlas-db", () => ({ readAtlasAssetText }));

let readAtlasPage: typeof import("@/lib/data/atlasPages").readAtlasPage;
beforeEach(async () => {
	vi.resetModules();
	readAtlasAssetText.mockClear();
	({ readAtlasPage } = await import("@/lib/data/atlasPages"));
});
const readIds = () => readAtlasAssetText.mock.calls.map(([, , id]) => id);

it("shares one read between requests for the same page", async () => {
	const [first, second] = await Promise.all([
		readAtlasPage("a"),
		readAtlasPage("a"),
	]);
	expect(first).toBe(second);
	expect(await readAtlasPage("a")).toBe(first);
	expect(readIds()).toEqual(["a"]);
});

it("drops the least recently used page past its limit", async () => {
	await readAtlasPage("a");
	await readAtlasPage("b");
	await readAtlasPage("a");
	await readAtlasPage("c");
	await readAtlasPage("a");
	expect(readIds()).toEqual(["a", "b", "c"]);
	await readAtlasPage("b");
	expect(readIds()).toEqual(["a", "b", "c", "b"]);
});

it("reads a page again after a failure", async () => {
	readAtlasAssetText.mockImplementationOnce(() => {
		throw new Error("unreadable");
	});
	await expect(readAtlasPage("a")).rejects.toThrow("unreadable");
	expect(await readAtlasPage("a")).toMatchObject({ id: "a" });
});
