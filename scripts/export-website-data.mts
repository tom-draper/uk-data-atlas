import { randomUUID } from "node:crypto";
import {
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import {
	buildLog,
	formatCount,
	openReadOnlyDatabase,
	websiteAssetsPath,
} from "@uk-data-atlas/atlas-db";
import {
	readAtlasDatasetUrls,
	readStoredAtlasDataset,
	readVersionedAtlasDataset,
} from "@uk-data-atlas/catalogue/node";
import { conversionManifestsDirectory } from "../lib/conversion/manifestFiles.ts";
import { websiteStaticTree } from "./precompress-public-data.mts";

/**
 * Writes the JSON the catalogue, atlas-pages and atlas-lookups routes serve
 * from SQLite, and the boundary scale manifests, to
 * `data/build/website-static/`, at the URL path each is
 * requested by, so Nginx can send it with precompressed copies. Next.js never
 * reads this tree: development and requests Nginx passes on still go through
 * the routes.
 */
async function exportWebsiteData(root: string) {
	const { directory } = websiteStaticTree(root);
	const files = new Map<string, Uint8Array>();

	for (const [output, url] of Object.entries(readAtlasDatasetUrls(root))) {
		const sha256 = url.split("/")[3]!;
		const stored = readStoredAtlasDataset(root, output, sha256);
		const body = stored
			? gunzipSync(stored.gzip)
			: readVersionedAtlasDataset(root, output, sha256);
		if (body === undefined) throw new Error(`Missing dataset ${url}`);
		files.set(url.slice(1), Buffer.from(body));
	}

	const database = openReadOnlyDatabase(websiteAssetsPath(root));
	try {
		for (const row of database
			.prepare("SELECT kind, id, sha256, gzip FROM website_asset")
			.all()) {
			const kind = String(row.kind);
			if (kind !== "pages" && kind !== "lookups")
				throw new Error(`Unknown website asset kind ${kind}`);
			const body = gunzipSync(row.gzip as Uint8Array);
			files.set(`data/atlas-${kind}/${String(row.id)}.json`, body);
			// Browsers ask for lookups by content hash (lib/data/atlasData.ts).
			if (kind === "lookups")
				files.set(
					`data/atlas-lookups/${String(row.sha256)}/${String(row.id)}.json`,
					body,
				);
		}
	} finally {
		database.release();
	}

	const manifests = conversionManifestsDirectory(root);
	for (const name of await readdir(manifests)) {
		if (!name.endsWith(".json") || name === "stamp.json") continue;
		files.set(
			`data/conversion-manifests/${name}`,
			await readFile(join(manifests, name)),
		);
	}

	// Unchanged files keep their modification time, and so their Nginx ETag.
	let written = 0;
	for (const [path, bytes] of files) {
		const target = join(directory, path);
		const current = await readFile(target).catch(() => undefined);
		if (current?.equals(bytes)) continue;
		await mkdir(dirname(target), { recursive: true });
		const temporary = `${target}.${randomUUID()}.tmp`;
		await writeFile(temporary, bytes);
		await rename(temporary, target);
		written++;
	}

	let removed = 0;
	for (const path of await readdir(directory, { recursive: true })) {
		const normal = path.replaceAll("\\", "/");
		if (normal.endsWith(".json") && !files.has(normal)) {
			for (const suffix of ["", ".br", ".gz"])
				await rm(join(directory, `${path}${suffix}`), { force: true });
			removed++;
		}
	}
	// Retired catalogue and lookup versions leave empty directories behind.
	for (const versioned of ["data/catalogue", "data/atlas-lookups"]) {
		const parent = join(directory, versioned);
		for (const entry of await readdir(parent, { withFileTypes: true }))
			if (
				entry.isDirectory() &&
				(await readdir(join(parent, entry.name))).length === 0
			)
				await rm(join(parent, entry.name), { recursive: true });
	}

	buildLog.info(
		`Exported website data: ${formatCount(files.size)} files, ${formatCount(written)} written, ${formatCount(removed)} removed.`,
	);
}

await exportWebsiteData(resolve(import.meta.dirname, ".."));
