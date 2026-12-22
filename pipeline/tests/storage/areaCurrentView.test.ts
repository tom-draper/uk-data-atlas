import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import { AREA_CURRENT_VIEW } from "../../src/storage/atlasAreas.ts";

type Version = { release: string; planned?: boolean; inInventory?: boolean };

/** The releases the view gives for one area with these versions. */
const currentReleases = (versions: Version[]) => {
	const database = new DatabaseSync(":memory:");
	try {
		database.exec(`
			CREATE TABLE geography (id INTEGER PRIMARY KEY, slug TEXT);
			CREATE TABLE area (id INTEGER PRIMARY KEY, geography_id INTEGER, code TEXT);
			CREATE TABLE area_release (id INTEGER PRIMARY KEY, release TEXT, planned INTEGER NOT NULL);
			CREATE TABLE area_version (id INTEGER PRIMARY KEY, area_id INTEGER, release_id INTEGER, name TEXT, aliases TEXT, area_m2 REAL, population INTEGER, in_inventory INTEGER NOT NULL, inventory_position INTEGER);
			INSERT INTO geography VALUES (1, 'lsoa');
			INSERT INTO area VALUES (1, 1, 'E01000001');
			CREATE VIEW v_area_current AS ${AREA_CURRENT_VIEW};
		`);
		versions.forEach(({ release, planned, inInventory = true }, index) => {
			database
				.prepare("INSERT INTO area_release VALUES (?, ?, ?)")
				.run(index + 1, release, planned ? 1 : 0);
			database
				.prepare(
					"INSERT INTO area_version (id, area_id, release_id, in_inventory) VALUES (?, 1, ?, ?)",
				)
				.run(index + 1, index + 1, inInventory ? 1 : 0);
		});
		return database
			.prepare("SELECT release FROM v_area_current")
			.all()
			.map(({ release }) => release);
	} finally {
		database.close();
	}
};

test("an area is current at its newest release", () => {
	assert.deepEqual(
		currentReleases([{ release: "2021-12" }, { release: "2011-12" }]),
		["2021-12"],
	);
});

test("a version in the inventory beats a later one that is not", () => {
	assert.deepEqual(
		currentReleases([
			{ release: "2011-12-ew-bgc-v3" },
			{ release: "2011-12-w-bgc", inInventory: false },
		]),
		["2011-12-ew-bgc-v3"],
	);
});

test("the newest is used when no version is in an inventory", () => {
	assert.deepEqual(
		currentReleases([
			{ release: "2011-12", inInventory: false },
			{ release: "2021-12", inInventory: false },
		]),
		["2021-12"],
	);
});

test("a planned release loses to any published one", () => {
	assert.deepEqual(
		currentReleases([
			{ release: "2024-05", inInventory: false },
			{ release: "2027-04-planned", planned: true },
		]),
		["2024-05"],
	);
});

test("an area only in a planned release still has a row", () => {
	assert.deepEqual(
		currentReleases([{ release: "2027-04-planned", planned: true }]),
		["2027-04-planned"],
	);
});
