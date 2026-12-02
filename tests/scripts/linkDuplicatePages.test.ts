import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { linkDuplicatePages } from "@/scripts/link-duplicate-pages.mts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "duplicate-pages-"));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const write = async (relative: string, text: string) => {
		const path = join(root, relative);
		await mkdir(join(path, ".."), { recursive: true });
		await writeFile(path, text);
		return path;
	};
	return { root, write };
}

test("hard-links a page's flight data to its identical full segment", async () => {
	const { root, write } = await fixture();
	const page = await write("places/E1.rsc", "flight");
	const segment = await write(
		"places/E1.segments/_full.segment.rsc",
		"flight",
	);
	const other = await write("places/E2.rsc", "flight!");

	expect(await linkDuplicatePages(root)).toEqual({ linked: 1, saved: 6 });
	expect((await stat(page)).ino).toBe((await stat(segment)).ino);
	expect((await stat(page)).nlink).toBe(2);
	expect(await readFile(segment, "utf8")).toBe("flight");
	expect((await stat(other)).nlink).toBe(1);

	expect(await linkDuplicatePages(root)).toEqual({ linked: 0, saved: 0 });
});

test("leaves same-sized files with different bytes and other file types alone", async () => {
	const { root, write } = await fixture();
	const first = await write("a.rsc", "abc");
	const second = await write("b.rsc", "abd");
	const html = await write("a.html", "abc");

	expect(await linkDuplicatePages(root)).toEqual({ linked: 0, saved: 0 });
	for (const path of [first, second, html])
		expect((await stat(path)).nlink).toBe(1);
});
