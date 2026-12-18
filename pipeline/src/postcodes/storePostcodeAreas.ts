import { randomUUID } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { sha256 } from "@uk-data-atlas/artifacts";
import type { PostcodeAreasArtifact } from "@uk-data-atlas/geography";

export const postcodeAreasDirectory = (root: string) =>
	join(root, "data/build/postcode-areas-component");

export function readPostcodeAreaComponent(root: string, path: string) {
	return gunzipSync(
		readFileSync(join(postcodeAreasDirectory(root), `${path}.gz`)),
	).toString("utf8");
}

const DISTANCE_FALLBACKS_FILE = "distance-fallbacks.json";

export function readPostcodeAreaDistanceFallbacks(
	root: string,
	artifact: PostcodeAreasArtifact,
): Array<number | null> | undefined {
	const path = join(postcodeAreasDirectory(root), DISTANCE_FALLBACKS_FILE);
	if (!existsSync(path)) return undefined;
	const { postcodeAreas, positions } = JSON.parse(
		readFileSync(path, "utf8"),
	) as {
		postcodeAreas: unknown;
		positions: unknown;
	};
	if (postcodeAreas !== artifact.contentHash) return undefined;
	if (
		!Array.isArray(positions) ||
		positions.length !== artifact.releases.length ||
		positions.some(
			(position, at) =>
				position !== null &&
				(!Number.isInteger(position) || position < 0 || position >= at),
		)
	)
		throw new Error(`Invalid postcode distance fallbacks in ${path}`);
	return positions as Array<number | null>;
}

export function storePostcodeAreas(
	root: string,
	artifact: PostcodeAreasArtifact,
	readShard: (path: string) => string,
	distanceFallbacks?: readonly (number | null)[],
) {
	const directory = postcodeAreasDirectory(root);
	const temporary = mkdtempSync(join(root, "data/build/.postcode-areas-"));
	const backup = `${directory}.${randomUUID()}.backup`;
	try {
		for (const entry of artifact.shards) {
			const text = readShard(entry.path);
			if (sha256(text) !== entry.contentHash)
				throw new Error(`Invalid postcode area shard ${entry.path}`);
			const path = join(temporary, `${entry.path}.gz`);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, gzipSync(text));
		}
		writeFileSync(
			join(temporary, "manifest.json"),
			JSON.stringify(artifact),
		);
		if (distanceFallbacks)
			writeFileSync(
				join(temporary, DISTANCE_FALLBACKS_FILE),
				JSON.stringify({
					postcodeAreas: artifact.contentHash,
					positions: distanceFallbacks,
				}),
			);
		if (existsSync(directory)) renameSync(directory, backup);
		try {
			renameSync(temporary, directory);
		} catch (error) {
			if (existsSync(backup)) renameSync(backup, directory);
			throw error;
		}
		rmSync(backup, { recursive: true, force: true });
	} finally {
		rmSync(temporary, { recursive: true, force: true });
	}
	return join(directory, "manifest.json");
}
