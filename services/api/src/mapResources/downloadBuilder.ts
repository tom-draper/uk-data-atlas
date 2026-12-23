import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deserialize, serialize } from "node:v8";
import type { DownloadBuild, DownloadBuilder } from "@uk-data-atlas/geometry";

/**
 * The heap one build may use. The largest published download needs under
 * 640 MB; a build that needs more fails alone and the server carries on.
 */
export const DOWNLOAD_HEAP_MB = 768;

/** Waits for the right to build, and returns what gives it back. */
export type BuildSlot = () => Promise<() => void>;

type Built = NonNullable<Awaited<ReturnType<DownloadBuilder>>>;

/** What the build process is sent on stdin. */
export type DownloadJob = { repositoryRoot: string; build: DownloadBuild };

export const readDownloadJob = (input: Buffer) =>
	deserialize(input) as DownloadJob;

/** `sha256:<hex>`, then the body's length in 16 digits, then the body. */
const HASH_LENGTH = 71;
const HEADER_LENGTH = HASH_LENGTH + 16;

export const downloadHeader = ({ body, contentHash }: Built) =>
	`${contentHash}${String(body.length).padStart(16, "0")}`;

/** Collects a built download into one buffer of its declared length. */
const downloadReader = () => {
	let header = Buffer.alloc(0);
	let body: Buffer | undefined;
	let length = 0;
	return {
		read(chunk: Buffer) {
			if (!body) {
				header = Buffer.concat([header, chunk]);
				if (header.length < HEADER_LENGTH) return;
				body = Buffer.allocUnsafeSlow(
					Number(
						header.toString("latin1", HASH_LENGTH, HEADER_LENGTH),
					),
				);
				chunk = header.subarray(HEADER_LENGTH);
			}
			length += chunk.copy(body, length);
		},
		/** Nothing at all says the download is unavailable. */
		finish(): Built | undefined {
			if (!body && header.length === 0) return undefined;
			if (!body || length !== body.length)
				throw new Error("The download build was cut short.");
			return {
				body,
				contentHash: header.toString("latin1", 0, HASH_LENGTH),
			};
		},
	};
};

const buildInProcess = (script: string, job: DownloadJob, heapMb: number) =>
	new Promise<Built | undefined>((resolve, reject) => {
		// The argument wins over a cap set in NODE_OPTIONS, which a worker
		// thread's resource limits would not.
		const child = spawn(
			process.execPath,
			[`--max-old-space-size=${heapMb}`, script],
			{ stdio: ["pipe", "pipe", "inherit"] },
		);
		const reader = downloadReader();
		child.stdout.on("data", reader.read);
		child.once("error", reject);
		// A process that dies before reading its job is reported by its exit.
		child.stdin.on("error", () => {});
		child.stdin.end(serialize(job));
		child.once("close", (code, signal) => {
			if (code !== 0)
				return reject(
					new Error(
						`The download build exited with ${signal ?? code}.`,
					),
				);
			try {
				resolve(reader.finish());
			} catch (error) {
				reject(error);
			}
		});
	});

/**
 * Builds each download in a process that exits afterwards, so a build can
 * neither exhaust the server's heap nor hold up its other requests, and all
 * its memory goes back to the system. Returns nothing where the bundled script
 * is absent, as when the server is run from source, and downloads are then
 * built in the server itself.
 */
export const createDownloadBuilder = (
	repositoryRoot: string,
	script: URL,
	slot: BuildSlot = async () => () => {},
	heapMb = DOWNLOAD_HEAP_MB,
): DownloadBuilder | undefined => {
	const path = fileURLToPath(script);
	if (!existsSync(path)) return undefined;
	return async (build) => {
		const release = await slot();
		try {
			return await buildInProcess(
				path,
				{ repositoryRoot, build },
				heapMb,
			);
		} finally {
			release();
		}
	};
};
