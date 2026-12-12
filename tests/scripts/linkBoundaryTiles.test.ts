import { createHash } from "node:crypto";
import {
	mkdtemp,
	mkdir,
	readFile,
	writeFile,
	rm,
	stat,
	rename,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { linkBoundaryTiles } from "@/scripts/link-boundary-tiles.mts";
import { websiteBoundaryReleases } from "@uk-data-atlas/areas";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "boundary-publish-"));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const source = join(root, "data/build");
	const target = join(root, "public/data");
	const bytes = Buffer.from([80, 77, 0, 255]);
	const releases = Object.fromEntries(
		await Promise.all(
			websiteBoundaryReleases().map(async ({ key, asset }) => {
				const href = asset.replace(".topojson", ".pmtiles");
				const relative = href.replace(/^\/data\//, "");
				await mkdir(dirname(join(source, relative)), {
					recursive: true,
				});
				await writeFile(join(source, relative), bytes);
				const properties = join(
					source,
					dirname(relative),
					"properties.json",
				);
				await mkdir(dirname(properties), { recursive: true });
				await writeFile(properties, '{"features":[]}');
				return [
					key,
					{ method: "shared-arcs", href, bytes: bytes.length },
				];
			}),
		),
	);
	const manifest = JSON.stringify({
		schemaVersion: 2,
		minZoom: 0,
		maxZoom: 12,
		releases,
	});
	await writeFile(join(source, "boundaries/tiles.json"), manifest);
	return { root, source, target, bytes, manifest };
}

test("publishes a complete generation, preserves hard links and removes legacy geometry", async () => {
	const { root, source, target, bytes } = await fixture();
	const directory = "boundaries/local-authority/2024-12-uk-bgc";
	const archive = `${directory}/boundaries.pmtiles`;
	await mkdir(join(target, directory, "chunks"), { recursive: true });
	await writeFile(join(target, archive), "old copy");
	for (const file of [
		"boundaries.topojson",
		"boundaries.topojson.gz",
		"chunks/E12000001.topojson",
		"chunks/index.json",
		"old.geojson",
	])
		await writeFile(join(target, directory, file), "legacy");
	await mkdir(join(target, "boundaries/ward/obsolete"), { recursive: true });
	await writeFile(
		join(target, "boundaries/ward/obsolete/properties.json"),
		"stale",
	);
	await linkBoundaryTiles(root);
	await linkBoundaryTiles(root);
	expect((await stat(join(target, archive))).ino).toBe(
		(await stat(join(source, archive))).ino,
	);
	expect(
		await readFile(join(target, directory, "properties.json"), "utf8"),
	).toBe('{"features":[]}');
	const published = JSON.parse(
		await readFile(join(target, "boundaries/tiles.json"), "utf8"),
	);
	const hash = createHash("sha256").update(bytes).digest("hex");
	expect(published.releases["localAuthority/2024-12-uk-bgc"].href).toBe(
		`/data/${directory}/${hash}.pmtiles`,
	);
	expect((await stat(join(target, directory, `${hash}.pmtiles`))).ino).toBe(
		(await stat(join(source, archive))).ino,
	);
	for (const file of [
		"boundaries.topojson",
		"boundaries.topojson.gz",
		"chunks/E12000001.topojson",
		"chunks/index.json",
		"old.geojson",
	])
		await expect(stat(join(target, directory, file))).rejects.toMatchObject(
			{ code: "ENOENT" },
		);
	await expect(stat(join(target, directory, "chunks"))).rejects.toMatchObject(
		{ code: "ENOENT" },
	);
	await expect(
		stat(join(target, "boundaries/ward/obsolete")),
	).rejects.toMatchObject({ code: "ENOENT" });
	await writeFile(join(source, `${archive}.new`), bytes);
	await rename(join(source, `${archive}.new`), join(source, archive));
	await linkBoundaryTiles(root);
	expect((await stat(join(target, archive))).ino).toBe(
		(await stat(join(source, archive))).ino,
	);
	expect(await readFile(join(target, archive))).toEqual(bytes);
}, 30_000);

test("refuses incomplete or corrupt generations before deleting any legacy data", async () => {
	const { root, source, target, manifest } = await fixture();
	const directory = join(target, "boundaries/ward/old");
	await mkdir(directory, { recursive: true });
	await writeFile(join(directory, "boundaries.topojson"), "keep");
	const broken = JSON.parse(manifest);
	delete broken.releases["ward/2026-05-uk-bgc"];
	await writeFile(
		join(source, "boundaries/tiles.json"),
		JSON.stringify(broken),
	);
	await expect(linkBoundaryTiles(root)).rejects.toThrow(
		"Missing boundary map resource",
	);
	await writeFile(join(source, "boundaries/tiles.json"), manifest);
	await writeFile(
		join(source, "boundaries/ward/2026-05-uk-bgc/boundaries.pmtiles"),
		"wrong size",
	);
	await expect(linkBoundaryTiles(root)).rejects.toThrow(
		"does not match manifest",
	);
	expect(await readFile(join(directory, "boundaries.topojson"), "utf8")).toBe(
		"keep",
	);
	await expect(
		stat(join(target, "boundaries/tiles.json")),
	).rejects.toMatchObject({ code: "ENOENT" });
});

test("changed archive bytes publish a new URL and retain old immutable bytes", async () => {
	const { root, source, target, bytes } = await fixture();
	const directory = "boundaries/ward/2026-05-uk-bgc";
	const archive = `${directory}/boundaries.pmtiles`;
	await linkBoundaryTiles(root);
	const oldHash = createHash("sha256").update(bytes).digest("hex");
	const updated = Buffer.from([80, 77, 1, 255]);
	await writeFile(join(source, `${archive}.new`), updated);
	await rename(join(source, `${archive}.new`), join(source, archive));
	await linkBoundaryTiles(root);
	const hash = createHash("sha256").update(updated).digest("hex");
	const published = JSON.parse(
		await readFile(join(target, "boundaries/tiles.json"), "utf8"),
	);
	expect(published.releases["ward/2026-05-uk-bgc"].href).toBe(
		`/data/${directory}/${hash}.pmtiles`,
	);
	expect(
		await readFile(join(target, directory, `${oldHash}.pmtiles`)),
	).toEqual(bytes);
	expect(await readFile(join(target, directory, `${hash}.pmtiles`))).toEqual(
		updated,
	);
	expect(await readFile(join(target, archive))).toEqual(updated);
});

// Seven full publishes, slow when the whole suite shares the disk.
test(
	"keeps two generations of archives and deletes anything older",
	{ timeout: 30_000 },
	async () => {
		const { root, source, target, bytes } = await fixture();
		const directory = "boundaries/ward/2026-05-uk-bgc";
		const archive = `${directory}/boundaries.pmtiles`;
		const hashed = (body: Buffer) =>
			join(
				target,
				directory,
				`${createHash("sha256").update(body).digest("hex")}.pmtiles`,
			);
		const publish = async (body: Buffer) => {
			await writeFile(join(source, `${archive}.new`), body);
			await rename(join(source, `${archive}.new`), join(source, archive));
			await linkBoundaryTiles(root);
		};
		await linkBoundaryTiles(root);
		const second = Buffer.from([80, 77, 1, 255]);
		const third = Buffer.from([80, 77, 2, 255]);
		await publish(second);
		await publish(third);
		await expect(stat(hashed(bytes))).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect(await readFile(hashed(second))).toEqual(second);
		expect(await readFile(hashed(third))).toEqual(third);
		// Publishing the same archives again is not a new generation.
		await linkBoundaryTiles(root);
		await linkBoundaryTiles(root);
		expect(await readFile(hashed(second))).toEqual(second);
		const previous = JSON.parse(
			await readFile(
				join(target, "boundaries/previous-archives.json"),
				"utf8",
			),
		);
		expect(previous).toContain(
			hashed(second).slice(join(target, "boundaries/").length),
		);
		await publish(bytes);
		await expect(stat(hashed(second))).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect(await readFile(hashed(third))).toEqual(third);
		expect(await readFile(hashed(bytes))).toEqual(bytes);
	},
);

test("keeps archives already on disk when no generation is recorded", async () => {
	const { root, target } = await fixture();
	const stray = join(
		target,
		"boundaries/ward/2026-05-uk-bgc",
		`${"a".repeat(64)}.pmtiles`,
	);
	await mkdir(dirname(stray), { recursive: true });
	await writeFile(stray, "earlier");
	await linkBoundaryTiles(root);
	expect(await readFile(stray, "utf8")).toBe("earlier");
	await linkBoundaryTiles(root);
	expect(await readFile(stray, "utf8")).toBe("earlier");
});
