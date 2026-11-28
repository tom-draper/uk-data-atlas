import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NONE } from "@uk-data-atlas/geography";
import type { PostcodeRow } from "../../src/crosswalk-weights/atoms";
import {
	placeByPostcode,
	postcodeLookupInput,
} from "../../src/crosswalk-weights/postcodeLookupPlacement";
import { placementInputs } from "../../src/crosswalk-weights/placements";

const row = (postcode: string, change: Partial<PostcodeRow> = {}) => ({
	postcode,
	terminated: false,
	largeUser: false,
	easting: 500_000,
	northing: 200_000,
	outputArea: "E00000001",
	...change,
});

test("places each postcode atom in its lookup area, in the order the atoms were made", async () => {
	const placement = await placeByPostcode(
		[
			row("AA1 1AA"),
			// Not atoms, so they take no place in the order.
			row("AA1 1AB", { terminated: true }),
			row("AA1 1AD", { largeUser: true }),
			row("AA1 1AE", { easting: undefined }),
			row("AA1 1AF", { outputArea: "" }),
			row("AA1 1AG"),
			// An atom the lookup does not hold, such as a newer postcode.
			row("AA1 1AH"),
		],
		new Map([
			["AA1 1AA", "E58000002"],
			["AA1 1AB", "E58000001"],
			["AA1 1AG", "E58000001"],
		]),
		// Three postcode atoms and one output area without a postcode.
		4,
		3,
	);
	assert.deepEqual(placement.codes, ["E58000001", "E58000002"]);
	assert.deepEqual([...placement.area], [1, 0, NONE, NONE]);
});

test("refuses rows that do not line up with the atoms", async () => {
	await assert.rejects(
		placeByPostcode([row("AA1 1AA")], new Map(), 2, 2),
		/1 postcode rows for 2 postcode atoms/,
	);
	await assert.rejects(
		placeByPostcode([row("AA1 1AA"), row("AA1 1AB")], new Map(), 1, 1),
		/More postcode rows than postcode atoms/,
	);
	await assert.rejects(
		placeByPostcode(
			[row("AA1 1AA")],
			new Map([["ZZ1 1ZZ", "E58000001"]]),
			1,
			1,
		),
		/placed no postcode atom/,
	);
});

test("a release placed by postcode lookup is never placed by its names-only geometry", () => {
	const root = mkdtempSync(join(tmpdir(), "atlas-lookup-placement-"));
	try {
		const inputOf = placementInputs(root, () => "sha256:names-only");
		// The lookup is not fetched, so the release has no input at all.
		assert.equal(
			inputOf("countyElectoralDivision", "2017-05-en-names"),
			undefined,
		);
		assert.equal(
			inputOf("countyElectoralDivision", "2023-05-en-bgc"),
			"sha256:names-only",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("only county electoral divisions of May 2017 are placed by postcode lookup", () => {
	assert.match(
		postcodeLookupInput("countyElectoralDivision", "2017-05-en-names")!,
		/postcode-to-county-electoral-division\/2017-05-en\//,
	);
	assert.equal(
		postcodeLookupInput("countyElectoralDivision", "2023-05-en-bgc"),
		undefined,
	);
});
