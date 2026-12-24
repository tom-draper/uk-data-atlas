import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AreaInventory, AreaReleaseArtifact } from "@uk-data-atlas/areas";
import {
	areaIdentityTable,
	compileLookupManifest,
	crosswalkTable,
	namedLocationMembersTable,
} from "@uk-data-atlas/areas";
import type { LookupNamedLocations } from "@uk-data-atlas/areas";
import { readStoredText, storedTextExists } from "@uk-data-atlas/artifacts";
import { artifactDirectory } from "@uk-data-atlas/atlas-db";
import {
	readCrosswalkById,
	readCrosswalkInventory,
} from "../storage/buildIntermediates.ts";

export const buildLookupManifest = (repositoryRoot: string) => {
	const publicDirectory = artifactDirectory(repositoryRoot);
	const read = <T>(path: string): T => {
		const fullPath = join(publicDirectory, path);
		if (!storedTextExists(fullPath)) {
			throw new Error(`Build ${path} before the lookup manifest.`);
		}
		return JSON.parse(readStoredText(fullPath)) as T;
	};
	const areaInventory = read<AreaInventory>("area-inventory.json");
	// The API renders a crosswalk from SQLite, where labels are the area
	// versions' names, not the ones its source file gave. Read the same rows,
	// so the hashes recorded here are those of the bytes it serves.
	const crosswalkInventory = readCrosswalkInventory(repositoryRoot);
	// Each table is built when the compiler asks for it and released after it
	// is rendered, so only one table's rows are in memory at a time.
	function* tables() {
		for (const release of areaInventory.releases) {
			if (release.status !== "available") continue;
			const artifact = read<AreaReleaseArtifact>(release.artifact);
			yield areaIdentityTable({
				geography: artifact.geography,
				boundaryRelease: artifact.boundaryRelease,
				artifact: release.artifact,
				contentHash: artifact.contentHash,
				areas: artifact.areas,
			});
		}
		for (const crosswalk of crosswalkInventory.crosswalks)
			yield crosswalkTable(
				readCrosswalkById(repositoryRoot, crosswalk),
				crosswalk.artifact,
			);
		yield namedLocationMembersTable(
			read<LookupNamedLocations>("named-locations.json"),
			"named-locations.json",
		);
	}
	const manifest = compileLookupManifest(tables());
	const outputPath = join(publicDirectory, "lookup-manifest.json");
	writeFileSync(outputPath, `${JSON.stringify(manifest, null, "\t")}\n`);
	return { outputPath, lookupCount: manifest.lookups.length };
};
