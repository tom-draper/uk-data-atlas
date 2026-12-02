import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readAreaAdapters } from "@uk-data-atlas/areas";
import { readAreaSourceAdapters } from "@uk-data-atlas/areas";
import { compileAreas } from "./areaInventory.ts";
import { createBoundaryRegistry } from "./buildBoundaryRegistry.ts";
import { artifactDirectory, configDirectory } from "@uk-data-atlas/atlas-db";

import { postcodeAreaArtifacts } from "../postcode-crosswalks/membership.ts";
import {
	plannedAreaArtifact,
	registeredPlannedReleases,
} from "./plannedBoundaries.ts";

export const buildAreaInventory = async (repositoryRoot: string) => {
	const outputDirectory = artifactDirectory(repositoryRoot);
	if (!existsSync(outputDirectory)) {
		throw new Error(
			`Create the API public directory before building: ${outputDirectory}`,
		);
	}
	const registry = createBoundaryRegistry(repositoryRoot);
	const { artifacts, inventory } = compileAreas(
		repositoryRoot,
		registry,
		readAreaAdapters(
			join(
				configDirectory(repositoryRoot),
				"area-property-adapters.json",
			),
		),
		readAreaSourceAdapters(
			join(configDirectory(repositoryRoot), "area-source-adapters.json"),
		),
		[
			...registeredPlannedReleases(registry.releases).map(
				plannedAreaArtifact,
			),
			...(await postcodeAreaArtifacts(repositoryRoot, registry.releases)),
		],
	);
	for (const artifact of artifacts) {
		const directory = join(outputDirectory, "areas", artifact.geography);
		mkdirSync(directory, { recursive: true });
		writeFileSync(
			join(directory, `${artifact.boundaryRelease}.json`),
			`${JSON.stringify(artifact, null, "\t")}\n`,
		);
	}
	const inventoryPath = join(outputDirectory, "area-inventory.json");
	writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, "\t")}\n`);
	return { inventoryPath, artifactCount: artifacts.length };
};
