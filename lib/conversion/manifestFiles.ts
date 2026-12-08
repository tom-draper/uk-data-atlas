import { join } from "node:path";
import { buildDirectory } from "@uk-data-atlas/atlas-db";

/**
 * Where `scripts/build-conversion-manifests.mts` writes each dataset's
 * `ConversionManifests`, one `<dataset>.json` per dataset. The website build
 * exports them for Nginx, and the route serves them in development.
 */
export const conversionManifestsDirectory = (root: string) =>
	join(buildDirectory(root), "conversion-manifests");
