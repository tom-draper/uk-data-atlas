import { createHash, randomUUID } from "node:crypto";
import {
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

/**
 * Writes `.br` and `.gz` copies beside the JSON files Nginx serves from
 * `public/data/`, so production can send them with `brotli_static` and
 * `gzip_static` instead of Next.js gzipping every response. Next.js ignores
 * the copies, so development is unchanged.
 *
 * These patterns must match the location in deploy/atlas-static-data.conf.
 */
export const SERVED_BY_NGINX = [
	/^datasets\/.+\.json$/,
	/^boundary-regions\/.+\.json$/,
	/^boundaries\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/properties\.json$/,
];

/** Nginx sends smaller files as they are. */
const MIN_BYTES = 1024;

const ENCODINGS = [".br", ".gz"] as const;

type Manifest = Record<string, string>;

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");

const writeAtomically = async (path: string, bytes: Uint8Array) => {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, bytes);
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
};

const servedFiles = async (publicData: string) =>
	(await readdir(publicData, { recursive: true }))
		.map((path) => path.replaceAll("\\", "/"))
		.filter((path) => SERVED_BY_NGINX.some((pattern) => pattern.test(path)))
		.sort();

const readManifest = async (path: string): Promise<Manifest> => {
	try {
		return JSON.parse(await readFile(path, "utf8")) as Manifest;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
};

/** Runs `task` over `items`, at most `limit` at a time. */
const forEachLimited = async <T,>(
	items: readonly T[],
	limit: number,
	task: (item: T) => Promise<void>,
) => {
	let next = 0;
	const worker = async () => {
		while (next < items.length) await task(items[next++]!);
	};
	await Promise.all(Array.from({ length: limit }, worker));
};

export async function precompressPublicData(root = resolve(".")) {
	const publicData = join(root, "public/data");
	const manifestPath = join(
		root,
		"data/build/precompressed-public-data.json",
	);
	const previous = await readManifest(manifestPath);
	const manifest: Manifest = {};
	const files = await servedFiles(publicData);
	let written = 0;

	await forEachLimited(files, availableParallelism(), async (path) => {
		const source = join(publicData, path);
		const bytes = await readFile(source);
		if (bytes.length < MIN_BYTES) {
			for (const extension of ENCODINGS)
				await rm(`${source}${extension}`, { force: true });
			return;
		}
		const hash = sha256(bytes);
		manifest[path] = hash;
		// The manifest records the source each copy was made from, so a
		// source replaced by an older file is still recompressed.
		if (previous[path] === hash) return;
		const [br, gz] = await Promise.all([
			brotli(bytes, {
				params: {
					[constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
					[constants.BROTLI_PARAM_QUALITY]: 11,
					[constants.BROTLI_PARAM_LGWIN]: 24,
					[constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
				},
			}),
			gzipAsync(bytes, { level: 9 }),
		]);
		await writeAtomically(`${source}.br`, br);
		await writeAtomically(`${source}.gz`, gz);
		written++;
	});

	// Remove copies whose source is gone, so Nginx cannot serve them.
	const served = new Set(files);
	let removed = 0;
	for (const path of await readdir(publicData, { recursive: true })) {
		const normal = path.replaceAll("\\", "/");
		const extension = ENCODINGS.find((ext) =>
			normal.endsWith(`.json${ext}`),
		);
		if (!extension) continue;
		const sourcePath = normal.slice(0, -extension.length);
		if (served.has(sourcePath) && manifest[sourcePath]) continue;
		await rm(join(publicData, path), { force: true });
		removed++;
	}

	await mkdir(dirname(manifestPath), { recursive: true });
	await writeAtomically(
		manifestPath,
		Buffer.from(`${JSON.stringify(manifest, null, "\t")}\n`),
	);
	console.log(
		`Precompressed public data: ${written} written, ${
			Object.keys(manifest).length - written
		} unchanged, ${removed} stale copies removed.`,
	);
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) ===
		resolve(import.meta.dirname, "precompress-public-data.mts")
) {
	if (process.argv.length > 2) {
		console.error("Usage: node scripts/precompress-public-data.mts");
		process.exit(1);
	}
	await precompressPublicData(resolve(import.meta.dirname, ".."));
}
