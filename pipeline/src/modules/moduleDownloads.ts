import {
	createReadStream,
	createWriteStream,
	existsSync,
	readdirSync,
	readFileSync,
} from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createZstdCompress, createZstdDecompress } from "node:zlib";
import {
	COMPRESSED_SUFFIX,
	type CompressedFile,
	type ModuleBuild,
} from "@uk-data-atlas/datasets/registry";
import { renderDownloadsFile } from "./buildFile.ts";
import { sha256OfFile } from "./buildModules.ts";

/**
 * Compresses module databases for a release, and unpacks them again. The
 * module build keeps the plain files, which the site and tests open directly;
 * only `data/dist` holds the compressed ones.
 */

/** Smallest output at the usual 8 MB window, so any zstd can unpack it. */
const LEVEL = 19;
/** Compression is single-threaded per file and holds about 100 MB for each. */
const JOBS = 4;

const compressFile = async (from: string, to: string) => {
	const { size } = await stat(from);
	const partial = `${to}.tmp`;
	try {
		await pipeline(
			createReadStream(from, { highWaterMark: 1 << 20 }),
			createZstdCompress({
				pledgedSrcSize: size,
				params: {
					[constants.ZSTD_c_compressionLevel]: LEVEL,
					[constants.ZSTD_c_checksumFlag]: 1,
				},
			}),
			createWriteStream(partial),
		);
		await rename(partial, to);
	} finally {
		await rm(partial, { force: true });
	}
};

/** Unpacks one file. A damaged download fails its checksum and throws. */
export const unpackFile = async (from: string, to: string) => {
	await mkdir(dirname(to), { recursive: true });
	await pipeline(
		createReadStream(from, { highWaterMark: 1 << 20 }),
		createZstdDecompress(),
		createWriteStream(to),
	);
};

export interface CompressModulesOptions {
	builds: Readonly<Record<string, ModuleBuild>>;
	/** The module build output, holding the plain databases. */
	built: string;
	/** Keeps compressed files, named by the SHA-256 of the plain file. */
	cache: string;
	/** Where the record of compressed sizes and checksums is written. */
	record: string;
	onCompress?: (path: string) => void;
}

const readRecord = (path: string): Record<string, CompressedFile> => {
	if (!existsSync(path)) return {};
	try {
		return (
			(
				JSON.parse(readFileSync(path, "utf8")) as {
					files?: Record<string, CompressedFile>;
				}
			).files ?? {}
		);
	} catch {
		return {};
	}
};

export const cachedDownload = (cache: string, sha256: string) =>
	join(cache, `${sha256}${COMPRESSED_SUFFIX}`);

/**
 * Compresses every module database not already in the cache and returns what
 * each came to, by the SHA-256 of the plain file. Cached files that no module
 * uses any more are removed.
 */
export const compressModules = async ({
	builds,
	built,
	cache,
	record,
	onCompress,
}: CompressModulesOptions): Promise<Record<string, CompressedFile>> => {
	const databases = Object.values(builds)
		.flatMap((build) => (build.status === "built" ? build.files : []))
		.filter(({ format }) => format === "sqlite")
		// Largest first, so the longest job does not start last.
		.sort((a, b) => b.bytes - a.bytes);
	await mkdir(cache, { recursive: true });
	const wanted = new Set(
		databases.map(({ sha256 }) => `${sha256}${COMPRESSED_SUFFIX}`),
	);
	for (const name of readdirSync(cache))
		if (!wanted.has(name)) await rm(join(cache, name), { force: true });

	const known = readRecord(record);
	const files: Record<string, CompressedFile> = {};
	const queue = [...databases];
	const work = async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const target = cachedDownload(cache, next.sha256);
			const before = known[next.sha256];
			if (
				!before ||
				!existsSync(target) ||
				(await sha256OfFile(target)) !== before.sha256
			) {
				onCompress?.(next.path);
				await compressFile(join(built, next.path), target);
			}
			files[next.sha256] = {
				bytes: (await stat(target)).size,
				sha256: await sha256OfFile(target),
			};
		}
	};
	await Promise.all(Array.from({ length: JOBS }, work));
	await mkdir(dirname(record), { recursive: true });
	await writeFile(record, renderDownloadsFile(files));
	return files;
};
