import { createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { link, readdir, rename, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildLog, formatBytes, formatCount } from "@uk-data-atlas/atlas-db";

const sha256 = async (path: string) => {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(path)) hash.update(chunk);
	return hash.digest("hex");
};

/**
 * Next writes each prerendered page's flight data twice, as `X.rsc` and
 * `X.segments/_full.segment.rsc`, with identical bytes. Every page is static,
 * so nothing rewrites these files after the build. Hard-link identical copies
 * so they are stored once; `rsync -aH` keeps the links on upload.
 */
export async function linkDuplicatePages(
	directory = resolve(".next/server/app"),
) {
	const bySize = new Map<number, string[]>();
	for (const name of await readdir(directory, { recursive: true })) {
		if (!name.endsWith(".rsc")) continue;
		const path = join(directory, name);
		const file = await stat(path);
		if (!file.isFile() || file.size === 0) continue;
		const group = bySize.get(file.size) ?? [];
		group.push(path);
		bySize.set(file.size, group);
	}
	let linked = 0;
	let saved = 0;
	for (const [size, paths] of bySize) {
		if (paths.length < 2) continue;
		const firstByHash = new Map<string, { path: string; ino: number }>();
		for (const path of paths.sort()) {
			const hash = await sha256(path);
			const { ino } = await stat(path);
			const first = firstByHash.get(hash);
			if (!first) {
				firstByHash.set(hash, { path, ino });
				continue;
			}
			if (first.ino === ino) continue;
			const temporary = `${path}.${randomUUID()}.tmp`;
			try {
				await link(first.path, temporary);
				await rename(temporary, path);
			} finally {
				await rm(temporary, { force: true });
			}
			linked += 1;
			saved += size;
		}
	}
	return { linked, saved };
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === resolve("scripts/link-duplicate-pages.mts")
) {
	linkDuplicatePages(process.argv[2] ? resolve(process.argv[2]) : undefined)
		.then(({ linked, saved }) =>
			buildLog.info(
				`Linked ${formatCount(linked)} duplicate page files, saving ${formatBytes(saved)}`,
			),
		)
		.catch((error: unknown) => {
			console.error(error);
			process.exitCode = 1;
		});
}
