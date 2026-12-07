import { createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import {
	link,
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	rmdir,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
	assertCompleteBoundaryResources,
	parseBoundaryResources,
} from "@uk-data-atlas/areas";

/** Publish only map resources and properties. Topologies stay private. */
export async function linkBoundaryTiles(
	root = resolve("."),
	destination = join(root, "public/data"),
) {
	const build = join(root, "data/build");
	const manifestPath = join(build, "boundaries/tiles.json");
	const manifestText = await readFile(manifestPath, "utf8");
	const manifest = parseBoundaryResources(JSON.parse(manifestText));
	assertCompleteBoundaryResources(manifest);
	const files: {
		source: string;
		relative: string;
		bytes: number | undefined;
		release: string;
	}[] = [];
	for (const [release, entry] of Object.entries(manifest.releases)) {
		const relative = entry.href.replace(/^\/data\//, "");
		const source = join(build, relative);
		const hash = createHash("sha256");
		for await (const chunk of createReadStream(source)) hash.update(chunk);
		const hashed = join(dirname(relative), `${hash.digest("hex")}.pmtiles`);
		files.push(
			{ source, relative: hashed, bytes: entry.bytes, release },
			// Retain the stable alias for one release, with revalidation.
			{
				source,
				relative: join(dirname(relative), "boundaries.pmtiles"),
				bytes: entry.bytes,
				release,
			},
			{
				source: join(build, dirname(relative), "properties.json"),
				relative: join(dirname(relative), "properties.json"),
				bytes: undefined,
				release,
			},
		);
		entry.href = `/data/${hashed.replaceAll("\\", "/")}`;
	}
	// Validate the whole generation before changing any public files.
	for (const file of files) {
		const built = await stat(file.source);
		if (
			!built.isFile() ||
			(file.bytes !== undefined && built.size !== file.bytes)
		)
			throw new Error(
				`Boundary resource does not match manifest: ${file.release}`,
			);
	}
	for (const { source, relative } of files) {
		const target = join(destination, relative);
		await mkdir(dirname(target), { recursive: true });
		const temporary = `${target}.${randomUUID()}.tmp`;
		try {
			await link(source, temporary);
			await rename(temporary, target);
		} finally {
			await rm(temporary, { force: true });
		}
	}
	const boundaryDirectory = join(destination, "boundaries");
	const retained = await retainedArchives(
		boundaryDirectory,
		Object.values(manifest.releases).map(({ href }) => href),
	);
	const current = new Set(
		files.map(({ relative }) =>
			relative.replace(/^boundaries\//, "").replaceAll("\\", "/"),
		),
	);
	for (const file of await readdir(boundaryDirectory, { recursive: true })) {
		const normal = file.replaceAll("\\", "/");
		if (
			normal.endsWith(".topojson") ||
			normal.endsWith(".topojson.gz") ||
			normal.endsWith("/boundaries.untiled.json") ||
			(/\.(?:pmtiles|geojson)$/.test(normal) &&
				!HASHED_ARCHIVE.test(normal) &&
				!current.has(normal)) ||
			(HASHED_ARCHIVE.test(normal) && !retained.keep.has(normal)) ||
			(normal.endsWith("/properties.json") && !current.has(normal)) ||
			normal.includes("/chunks/")
		)
			await rm(join(boundaryDirectory, file), { force: true });
	}
	const directories = await readdir(boundaryDirectory, { recursive: true });
	directories.sort(
		(a, b) => b.split(/[\\/]/).length - a.split(/[\\/]/).length,
	);
	for (const directory of directories) {
		const path = join(boundaryDirectory, directory);
		if (
			(await stat(path)).isDirectory() &&
			(await readdir(path)).length === 0
		)
			await rmdir(path);
	}
	await writeAtomically(
		join(boundaryDirectory, PREVIOUS_ARCHIVES),
		`${JSON.stringify(retained.previous, null, "\t")}\n`,
	);
	await writeAtomically(
		join(boundaryDirectory, "tiles.json"),
		`${JSON.stringify(manifest, null, "\t")}\n`,
	);
}

const writeAtomically = async (path: string, text: string) => {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, text);
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
};

/** The archives the generation before the published one listed. */
const PREVIOUS_ARCHIVES = "previous-archives.json";

const HASHED_ARCHIVE = /[a-f0-9]{64}\.pmtiles$/;

const readJson = async (path: string): Promise<unknown> => {
	try {
		return JSON.parse(await readFile(path, "utf8"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT")
			return undefined;
		throw error;
	}
};

/**
 * Content-hashed archive URLs are cached as immutable, and a tab that loaded
 * an earlier `tiles.json` keeps asking for the archives it listed. Keep the
 * current generation and the one before it, so a tab open across a deploy
 * still draws, and delete anything older so archives stop accumulating.
 *
 * A run that publishes the same archives again is not a new generation: the
 * generation before it stays recorded in `previous-archives.json`. Without
 * that record, as on a tree from before it existed, every archive already
 * published counts as the previous generation and is kept once more.
 */
const retainedArchives = async (directory: string, hrefs: string[]) => {
	const relative = (href: string) =>
		href.replace(/^\/data\/boundaries\//, "");
	const next = hrefs.map(relative).sort();
	const published = (await readJson(join(directory, "tiles.json"))) as
		{ releases?: Record<string, { href?: string }> } | undefined;
	const publishedArchives = Object.values(published?.releases ?? {})
		.flatMap(({ href }) => (href ? [relative(href)] : []))
		.sort();
	const recorded = await readJson(join(directory, PREVIOUS_ARCHIVES));
	const unchanged =
		publishedArchives.length > 0 &&
		publishedArchives.length === next.length &&
		publishedArchives.every((path, index) => path === next[index]);
	let previous: string[];
	if (publishedArchives.length > 0 && !unchanged)
		previous = publishedArchives;
	else if (Array.isArray(recorded))
		previous = recorded.filter((path) => typeof path === "string");
	else
		previous = (await readdir(directory, { recursive: true })).map((path) =>
			path.replaceAll("\\", "/"),
		);
	previous = previous
		.filter((path) => HASHED_ARCHIVE.test(path) && !next.includes(path))
		.sort();
	return { previous, keep: new Set([...next, ...previous]) };
};

if (
	process.argv[1] &&
	resolve(process.argv[1]) === resolve("scripts/link-boundary-tiles.mts")
) {
	void linkBoundaryTiles(
		undefined,
		process.argv[2] ? resolve(process.argv[2]) : undefined,
	).catch((error: unknown) => {
		console.error(error);
		process.exitCode = 1;
	});
}
