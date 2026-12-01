import { join } from "node:path";
import type { AreaInventory, AreaReleaseArtifact } from "@uk-data-atlas/areas";
import { createAreaLookup, LazyAreaLookup } from "@uk-data-atlas/areas";
import { readJsonSync } from "../lib/json.ts";

export const readCompiledAreaLookup = (
	outputDirectory: string,
	maxCachedRecords?: number,
) => {
	const inventory = readJsonSync(
		join(outputDirectory, "area-inventory.json"),
	) as AreaInventory;
	if (inventory.schemaVersion !== 1 || !Array.isArray(inventory.releases)) {
		throw new Error("Invalid area inventory before compiling crosswalks.");
	}
	const readRelease = (
		release: Extract<
			AreaInventory["releases"][number],
			{ status: "available" }
		>,
	) => {
		const path = join(outputDirectory, release.artifact);
		const artifact = readJsonSync(path) as AreaReleaseArtifact;
		if (
			artifact.schemaVersion !== 1 ||
			artifact.contentHash !== release.contentHash ||
			!Array.isArray(artifact.areas)
		) {
			throw new Error(`Invalid area release artifact at ${path}`);
		}
		return artifact;
	};
	const areaLookup =
		maxCachedRecords === undefined
			? createAreaLookup(
					inventory.releases
						.filter((release) => release.status === "available")
						.map(readRelease),
				)
			: new LazyAreaLookup(
					(release) => readRelease(release).areas,
					inventory,
					maxCachedRecords,
				);
	return {
		areaLookup,
		areaInventoryHash: inventory.contentHash,
	};
};
