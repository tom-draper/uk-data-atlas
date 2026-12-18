import { join } from "node:path";

/**
 * Where build output and inputs sit on disk. Builders and readers take the
 * repository root and ask here for a path, so moving an
 * output tree is a change to this file rather than to every stage.
 */

/** The API project directory, which holds `openapi.yaml` and its config. */
export const apiRootOf = (repositoryRoot: string) =>
	join(/* turbopackIgnore: true */ repositoryRoot, "services", "api");

/** The directory the build writes its generated artifacts to. */
export const artifactDirectory = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"artifacts",
	);

/**
 * The shared release the pipeline builds under `data/build`. The servers read
 * it from disk at run time, so Turbopack is told not to trace it into the
 * Next.js output, where it would match every file in the build tree.
 */
export const buildDirectory = (repositoryRoot: string) =>
	join(/* turbopackIgnore: true */ repositoryRoot, "data", "build");

export const compiledObservationDirectory = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"compiled-observations",
	);

/** The release SQLite database, given the repository root. */
export const atlasDatabasePath = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"atlas.sqlite",
	);

/**
 * The database the build writes first, holding areas, crosswalks and named
 * locations once `atlas-sqlite` has run. `assemble-atlas` copies it into
 * `atlas.sqlite`, so stages that run before that read this file.
 */
export const atlasBaseDatabasePath = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"atlas-base.sqlite",
	);

/**
 * The website's precompressed pages and lookups. Only the Next.js website
 * reads them, so they stay out of `atlas.sqlite`, which is the API's data.
 */
export const websiteAssetsPath = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"website-assets.sqlite",
	);

/** The reviewed configuration the compilers read, kept with the API project. */
export const configDirectory = (repositoryRoot: string) =>
	join(/* turbopackIgnore: true */ apiRootOf(repositoryRoot), "config");

/** Generated statistics metadata, given the repository root. */
export const statisticsVocabularyPath = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"statistics-vocabulary.json",
	);

export const statisticsReadPathPath = (repositoryRoot: string) =>
	join(
		/* turbopackIgnore: true */ buildDirectory(repositoryRoot),
		"statistics-read-path.json",
	);
