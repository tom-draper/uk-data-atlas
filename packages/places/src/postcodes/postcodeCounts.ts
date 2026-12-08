import { type PostcodeAreasArtifact, releaseKey } from "./postcodeAreas.ts";
import type { PostcodeIndexArtifact } from "@uk-data-atlas/geography";

import type {
	PostcodeCounts,
	PostcodeCountsArtifact,
} from "@uk-data-atlas/geography";
export type {
	PostcodeCounts,
	PostcodeCountsArtifact,
} from "@uk-data-atlas/geography";

export const postcodeCountsMismatch = (
	metadata: Omit<PostcodeCountsArtifact, "releases"> & {
		releases: unknown;
	},
	computedHash: string,
	postcodeIndex: PostcodeIndexArtifact,
	postcodeAreas: PostcodeAreasArtifact,
): string | undefined => {
	if (metadata.schemaVersion !== 1 || !Array.isArray(metadata.releases))
		return "is malformed";
	if (computedHash !== metadata.contentHash)
		return "does not match its own content hash";
	if (metadata.postcodeIndex !== postcodeIndex.contentHash)
		return "was not compiled from the current postcode index";
	if (metadata.postcodeAreas !== postcodeAreas.contentHash)
		return "was not compiled from the current postcode area index";
	return undefined;
};

/**
 * Per-area counts derived from the postcode placements artifact. Counts are
 * looked up one area at a time, so the full table stays on disk.
 */
export class PostcodeCountsIndex {
	private readonly releases: ReadonlySet<string>;
	private readonly lookup: (
		geography: string,
		boundaryRelease: string,
		code: string,
	) => Omit<PostcodeCounts, "edition"> | undefined;
	private readonly edition: string;
	constructor(
		releases: Iterable<{ geography: string; boundaryRelease: string }>,
		lookup: PostcodeCountsIndex["lookup"],
		edition: string,
	) {
		this.releases = new Set(
			Array.from(releases, (release) =>
				releaseKey(release.geography, release.boundaryRelease),
			),
		);
		this.lookup = lookup;
		this.edition = edition;
	}

	forArea(
		geography: string,
		boundaryRelease: string,
		code: string,
	): PostcodeCounts | undefined {
		if (!this.releases.has(releaseKey(geography, boundaryRelease)))
			return undefined;
		return {
			...(this.lookup(geography, boundaryRelease, code) ?? {
				live: 0,
				terminated: 0,
				largeUser: 0,
			}),
			edition: this.edition,
		};
	}
}
