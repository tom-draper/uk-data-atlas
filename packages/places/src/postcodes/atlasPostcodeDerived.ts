export {
	readSqlitePostcodeAreas,
	readSqlitePostcodeAreaShard,
} from "./atlasPostcodeAreaReader.ts";
import { createHash } from "node:crypto";
import {
	openReadOnlyDatabase,
	readCachePayload,
	requireAtlasCache,
	type ReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";
import type {
	PostcodeCounts,
	PostcodeCountsArtifact,
} from "@uk-data-atlas/geography";

type CountsRelease = PostcodeCountsArtifact["releases"][number];

/** The postcode counts artifact without its per-area rows. */
export type PostcodeCountsMetadata = Omit<
	PostcodeCountsArtifact,
	"releases"
> & {
	releases: Array<Omit<CountsRelease, "areas">>;
};

const readMetadata = (repositoryRoot: string): PostcodeCountsMetadata =>
	JSON.parse(
		readCachePayload(repositoryRoot, "postcode-counts", "postcode-counts"),
	);

const releaseAreas = (
	database: ReadOnlyDatabase,
	release: Omit<CountsRelease, "areas">,
): CountsRelease["areas"] =>
	Object.fromEntries(
		database
			.prepare(
				"SELECT code, live, terminated, large_user FROM postcode_count WHERE geography = ? AND boundary_release = ? ORDER BY code",
			)
			.all(release.geography, release.boundaryRelease)
			.map((row) => [
				String(row.code),
				{
					live: Number(row.live),
					terminated: Number(row.terminated),
					largeUser: Number(row.large_user),
				},
			]),
	);

export function readSqlitePostcodeCounts(
	repositoryRoot: string,
): PostcodeCountsArtifact {
	const metadata = readMetadata(repositoryRoot);
	const database = openReadOnlyDatabase(
		requireAtlasCache(repositoryRoot, "postcode-counts"),
	);
	try {
		return {
			...metadata,
			releases: metadata.releases.map((release) => ({
				...release,
				areas: releaseAreas(database, release),
			})),
		};
	} finally {
		database.release();
	}
}

/**
 * The stored postcode counts' metadata and the content hash of the whole
 * artifact, read one release at a time so the rows are never all in memory.
 * The hash covers the same JSON that `readSqlitePostcodeCounts` would give.
 */
export function readSqlitePostcodeCountsSummary(repositoryRoot: string): {
	path: string;
	metadata: PostcodeCountsMetadata;
	computedHash: string;
} {
	const metadata = readMetadata(repositoryRoot);
	const path = requireAtlasCache(repositoryRoot, "postcode-counts");
	const { contentHash: _, ...body } = metadata;
	const marker = "\u0000releases";
	const [head, tail] = JSON.stringify({ ...body, releases: marker }).split(
		JSON.stringify(marker),
	);
	const hash = createHash("sha256").update(head!).update("[");
	const database = openReadOnlyDatabase(path);
	try {
		metadata.releases.forEach((release, index) => {
			if (index > 0) hash.update(",");
			hash.update(
				JSON.stringify({
					...release,
					areas: releaseAreas(database, release),
				}),
			);
		});
	} finally {
		database.release();
	}
	hash.update("]").update(tail!);
	return { path, metadata, computedHash: `sha256:${hash.digest("hex")}` };
}

/** One area's stored postcode counts, or undefined when it has none. */
export function readSqlitePostcodeCountsForArea(
	path: string,
	geography: string,
	boundaryRelease: string,
	code: string,
): Omit<PostcodeCounts, "edition"> | undefined {
	const database = openReadOnlyDatabase(path);
	try {
		const row = database
			.prepare(
				"SELECT live, terminated, large_user FROM postcode_count WHERE geography = ? AND boundary_release = ? AND code = ?",
			)
			.get(geography, boundaryRelease, code);
		if (!row) return undefined;
		return {
			live: Number(row.live),
			terminated: Number(row.terminated),
			largeUser: Number(row.large_user),
		};
	} finally {
		database.release();
	}
}
