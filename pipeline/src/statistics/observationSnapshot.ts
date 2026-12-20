import { createHash } from "node:crypto";
import {
	atlasBaseDatabasePath,
	buildDirectory,
	statisticsReadPathPath,
} from "@uk-data-atlas/atlas-db";
import {
	closeSync,
	existsSync,
	openSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../lib/hash.ts";

// Bump when the reconstruction of canonical observation text changes.
const readerVersion = 1;

export const observationSnapshotPath = (repositoryRoot: string) =>
	join(buildDirectory(repositoryRoot), "observation-snapshot");

export function observationSnapshotIdentity(repositoryRoot: string) {
	const database = atlasBaseDatabasePath(repositoryRoot);
	// The build publishes a standalone database. A writable SQLite generation
	// with a journal or WAL cannot be identified by the database file alone.
	if (existsSync(`${database}-wal`) || existsSync(`${database}-journal`))
		return undefined;
	const files = [database, statisticsReadPathPath(repositoryRoot)].map(
		(path) => {
			const { dev, ino, size, mtimeNs, ctimeNs } = statSync(path, {
				bigint: true,
			});
			return [dev, ino, size, mtimeNs, ctimeNs].map(String);
		},
	);
	return sha256Hex(JSON.stringify([readerVersion, process.version, files]));
}

type SnapshotIndex = {
	identity: string;
	entries: Record<string, string>;
};

export type ObservationSnapshot = {
	read?(key: string): string | undefined;
	write?(key: string, text: string): void;
};

export function writeObservationSnapshot(directory: string) {
	const entries: SnapshotIndex["entries"] = {};
	// Encode once into a reusable buffer even for the largest observations.
	// Three bytes per UTF-16 code unit is enough for any UTF-8 encoding.
	const chunkSize = 64 * 1024;
	const buffer = Buffer.allocUnsafe(3 * chunkSize);
	return {
		entries,
		write(key: string, text: string) {
			const hash = createHash("sha256");
			const fd = openSync(join(directory, key), "w");
			try {
				for (let start = 0; start < text.length;) {
					let end = Math.min(start + chunkSize, text.length);
					const last = text.charCodeAt(end - 1);
					// Keep surrogate pairs inside a single UTF-8 write.
					if (end < text.length && last >= 0xd800 && last <= 0xdbff)
						end--;
					const bytes = buffer.write(text.slice(start, end), "utf8");
					const block = buffer.subarray(0, bytes);
					hash.update(block);
					writeFileSync(fd, block);
					start = end;
				}
			} finally {
				closeSync(fd);
			}
			entries[key] = hash.digest("hex");
		},
	};
}

export function publishObservationSnapshot(
	directory: string,
	destination: string,
	index: SnapshotIndex,
) {
	writeFileSync(join(directory, "index.json"), JSON.stringify(index));
	// The stage owns this directory. During replacement a reader can miss
	// the index and use SQLite, and a partial generation stays in scratch.
	rmSync(destination, { recursive: true, force: true });
	renameSync(directory, destination);
}

export function readObservationSnapshot(
	directory: string,
	identity: string | undefined,
): ObservationSnapshot | undefined {
	if (identity === undefined) return;
	try {
		const index = JSON.parse(
			readFileSync(join(directory, "index.json"), "utf8"),
		) as Partial<SnapshotIndex> | null;
		const entries = index?.entries;
		if (
			index?.identity !== identity ||
			!entries ||
			typeof entries !== "object" ||
			Array.isArray(entries)
		)
			return;
		return {
			read(key) {
				const hash = entries[key];
				if (typeof hash !== "string") return;
				try {
					const text = readFileSync(join(directory, key), "utf8");
					if (sha256Hex(text) === hash) return text;
				} catch {
					// A missing or unreadable block is a cache miss.
				}
			},
		};
	} catch {
		// The snapshot can be absent, or its index can be incomplete.
	}
}
