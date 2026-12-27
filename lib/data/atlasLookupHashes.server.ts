import { existsSync } from "node:fs";
import {
	openReadOnlyDatabase,
	websiteAssetsPath,
} from "@uk-data-atlas/atlas-db";

/**
 * The SHA-256 of each lookup's JSON by id, or none where the website assets
 * have not been built.
 */
export function readAtlasLookupHashes(root: string): Record<string, string> {
	const path = websiteAssetsPath(root);
	if (!existsSync(path)) return {};
	const database = openReadOnlyDatabase(path);
	try {
		return Object.fromEntries(
			database
				.prepare(
					"SELECT id, sha256 FROM website_asset WHERE kind = 'lookups' ORDER BY id",
				)
				.all()
				.map((row) => [String(row.id), String(row.sha256)]),
		);
	} finally {
		database.release();
	}
}
