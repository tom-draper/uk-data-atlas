import {
	ATLAS_LOOKUPS_DIRECTORY,
	ATLAS_LOOKUPS_MANIFEST,
	ATLAS_PAGES_DIRECTORY,
	ATLAS_PAGES_MANIFEST,
	atlasAssetsDirectory,
	type AtlasAssetEntry,
} from "./atlasAssets.ts";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { StoredFile } from "@uk-data-atlas/artifacts";

type AtlasAssetKind = {
	manifest: string;
	directory: string;
	/** The manifest field that lists the entries. */
	field: string;
	idPattern: RegExp;
	noun: string;
};

/** The built files of one kind by id, or none where they have not been built. */
const readAtlasAssets = (
	repositoryRoot: string,
	kind: AtlasAssetKind,
): Map<string, StoredFile> => {
	const directory = atlasAssetsDirectory(repositoryRoot);
	const manifestPath = resolve(directory, kind.manifest);
	if (!existsSync(manifestPath)) return new Map();
	const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
	const entries: AtlasAssetEntry[] = manifest[kind.field];
	if (manifest.schemaVersion !== 1 || !Array.isArray(entries))
		throw new Error(`${kind.manifest} is not schema version 1.`);
	return new Map(
		entries.map((entry) => {
			if (
				!kind.idPattern.test(entry.id) ||
				entry.artifact !== `${kind.directory}/${entry.id}.json.gz`
			)
				throw new Error(`Invalid ${kind.noun} path ${entry.artifact}`);
			const path = resolve(directory, entry.artifact);
			if (statSync(path).size !== entry.gzipBytes)
				throw new Error(
					`${kind.noun[0].toUpperCase()}${kind.noun.slice(1)} size mismatch at ${path}`,
				);
			return [
				entry.id,
				{
					path,
					bytes: entry.bytes,
					gzipBytes: entry.gzipBytes,
					contentHash: entry.contentHash,
				},
			];
		}),
	);
};

/** The built lookups by id, or none where they have not been built. */
export const readAtlasLookups = (repositoryRoot: string) =>
	readAtlasAssets(repositoryRoot, {
		manifest: ATLAS_LOOKUPS_MANIFEST,
		directory: ATLAS_LOOKUPS_DIRECTORY,
		field: "lookups",
		idPattern: /^[a-z0-9-]+$/,
		noun: "atlas lookup",
	});

/** The built pages by id, or none where they have not been built. */
export const readAtlasPages = (repositoryRoot: string) =>
	readAtlasAssets(repositoryRoot, {
		manifest: ATLAS_PAGES_MANIFEST,
		directory: ATLAS_PAGES_DIRECTORY,
		field: "pages",
		idPattern: /^[A-Za-z0-9-]+$/,
		noun: "atlas page",
	});
