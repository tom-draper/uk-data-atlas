import { createHash, randomUUID } from "node:crypto";
import {
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import {
	brotliCompress,
	brotliDecompressSync,
	constants,
	gunzipSync,
	gzip,
} from "node:zlib";
import { buildLog } from "@uk-data-atlas/atlas-db";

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

/** A tree whose matching JSON files Nginx serves with their copies. */
export type PrecompressedTree = {
	directory: string;
	patterns: readonly RegExp[];
	/** Records the source each copy was made from. */
	manifestPath: string;
};

export const publicDataTree = (root: string): PrecompressedTree => ({
	directory: join(root, "public/data"),
	patterns: SERVED_BY_NGINX,
	manifestPath: join(root, "data/build/precompressed-public-data.json"),
});

/**
 * The catalogue, page and lookup payloads scripts/export-website-data.mts
 * writes, laid out by URL path. These patterns must match the locations in
 * deploy/atlas-static-data.conf.
 */
export const websiteStaticTree = (root: string): PrecompressedTree => ({
	directory: join(root, "data/build/website-static"),
	patterns: [
		/^data\/catalogue\/[a-f0-9]{64}\/[a-z0-9-]+\.json$/,
		/^data\/atlas-pages\/[A-Za-z0-9-]+\.json$/,
		/^data\/atlas-lookups\/(?:[a-f0-9]{64}\/)?[A-Za-z0-9-]+\.json$/,
		/^data\/conversion-manifests\/[a-z0-9-]+\.json$/,
	],
	manifestPath: join(root, "data/build/precompressed-website-static.json"),
});

const servedFiles = async ({ directory, patterns }: PrecompressedTree) =>
	(await readdir(directory, { recursive: true }))
		.map((path) => path.replaceAll("\\", "/"))
		.filter((path) => patterns.some((pattern) => pattern.test(path)))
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

export async function precompressTree(tree: PrecompressedTree) {
	const { directory: publicData, manifestPath } = tree;
	const previous = await readManifest(manifestPath);
	const manifest: Manifest = {};
	const files = await servedFiles(tree);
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
		// source replaced by an older file is still recompressed. A rebuild
		// that clears a directory takes the copies with it.
		if (
			previous[path] === hash &&
			ENCODINGS.every((extension) => existsSync(`${source}${extension}`))
		)
			return;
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
	return {
		written,
		unchanged: Object.keys(manifest).length - written,
		removed,
	};
}

/**
 * Checks every served file over the size threshold has both copies and that
 * each decompresses to exactly its source. Returns the problems found.
 */
export async function checkPrecompressedTree(tree: PrecompressedTree) {
	const publicData = tree.directory;
	const problems: string[] = [];
	await forEachLimited(
		await servedFiles(tree),
		availableParallelism(),
		async (path) => {
			const source = join(publicData, path);
			const bytes = await readFile(source);
			if (bytes.length < MIN_BYTES) return;
			const hash = sha256(bytes);
			for (const [extension, decode] of [
				[".br", brotliDecompressSync],
				[".gz", gunzipSync],
			] as const) {
				let copy: Buffer;
				try {
					copy = await readFile(`${source}${extension}`);
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT")
						throw error;
					problems.push(`missing ${path}${extension}`);
					continue;
				}
				if (sha256(decode(copy)) !== hash)
					problems.push(`stale ${path}${extension}`);
			}
		},
	);
	return problems.sort();
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) ===
		resolve(import.meta.dirname, "precompress-public-data.mts")
) {
	const args = process.argv.slice(2);
	if (args.length > 1 || (args[0] !== undefined && args[0] !== "--check")) {
		console.error(
			"Usage: node scripts/precompress-public-data.mts [--check]",
		);
		process.exit(1);
	}
	const root = resolve(import.meta.dirname, "..");
	const trees = [publicDataTree(root), websiteStaticTree(root)].filter(
		(tree) => existsSync(tree.directory),
	);
	if (args[0] === "--check") {
		const problems = (
			await Promise.all(
				trees.map(async (tree) =>
					(await checkPrecompressedTree(tree)).map(
						(problem) =>
							`${relative(root, tree.directory)}: ${problem}`,
					),
				),
			)
		).flat();
		if (problems.length) {
			console.error(
				`Precompressed data does not match its sources:\n${problems
					.map((problem) => `  ${problem}`)
					.join("\n")}`,
			);
			process.exit(1);
		}
		buildLog.info(
			`Precompressed data matches its sources: ${trees
				.map((tree) => relative(root, tree.directory))
				.join(", ")}.`,
		);
	} else {
		for (const tree of trees) {
			const { written, unchanged, removed } = await precompressTree(tree);
			buildLog.info(
				`Precompressed ${relative(root, tree.directory)}: ${written} written, ${unchanged} unchanged, ${removed} stale copies removed.`,
			);
		}
	}
}
