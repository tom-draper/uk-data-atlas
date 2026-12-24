import assert from "node:assert/strict";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { readApiCatalogues } from "../../src/server";
import { route } from "../boundRoute";

const catalogues = readApiCatalogues(
	resolve(import.meta.dirname, "../../../.."),
);

// A lookup is refused when it renders other bytes than the manifest lists, so
// one the build hashed from a different copy of the data can never be fetched.
test("every listed lookup downloads", () => {
	const lookups = catalogues.lookupManifest?.lookups;
	assert.ok(lookups?.length);
	const refused = lookups.filter(
		({ id }) =>
			route("GET", `/v1/lookups/${id}`, catalogues).status !== 200,
	);
	expect(refused.map(({ id }) => id)).toEqual([]);
}, 600_000);
