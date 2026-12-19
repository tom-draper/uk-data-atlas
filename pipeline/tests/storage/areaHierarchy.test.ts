import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import { writeAreaHierarchy } from "../../src/storage/areaHierarchy.ts";

test("hierarchy keeps membership evidence and labels uncertain assignments", () => {
	const build = () => {
		const db = new DatabaseSync(":memory:");
		db.exec(`CREATE TABLE area_version(id INTEGER PRIMARY KEY);
		CREATE TABLE crosswalk(id INTEGER PRIMARY KEY, method TEXT, purpose TEXT, from_release_id INTEGER, to_release_id INTEGER);
		CREATE TABLE crosswalk_edge(crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, PRIMARY KEY (crosswalk_id, from_version_id, to_version_id)) WITHOUT ROWID;
		CREATE INDEX crosswalk_edge_to ON crosswalk_edge (to_version_id, crosswalk_id);
		CREATE INDEX crosswalk_edge_from ON crosswalk_edge (from_version_id);
		INSERT INTO area_version VALUES (1),(2),(3);
		INSERT INTO crosswalk VALUES (1,'clean-containment',NULL,10,20),(2,'best-fit',NULL,10,30),
		(3,'geometric-containment','membership',10,30),(4,'official-lookup','membership',10,20),
		(5,'official-lookup','identity',10,20),(6,'area-overlap',NULL,10,20);
		INSERT INTO crosswalk_edge VALUES (1,1,2),(2,1,3),(3,1,3),(4,1,2),(5,1,2),(6,1,2);`);
		writeAreaHierarchy(db);
		const rows = db
			.prepare("SELECT * FROM area_hierarchy ORDER BY crosswalk_id")
			.all();
		assert.deepEqual(
			rows.map((row) => row.accuracy),
			["exact", "approximate", "approximate", "approximate"],
		);
		assert.equal(
			db
				.prepare(
					"SELECT count(*) AS n FROM area_hierarchy WHERE child_version_id = 1",
				)
				.get()!.n,
			4,
		);
		assert.equal(
			db
				.prepare(
					"SELECT count(*) AS n FROM area_hierarchy WHERE parent_version_id = 2",
				)
				.get()!.n,
			2,
		);
		assert.deepEqual(
			db
				.prepare(
					"SELECT crosswalk_id FROM area_hierarchy WHERE child_release_id = 10 AND parent_release_id = 30 ORDER BY 1",
				)
				.all()
				.map((row) => row.crosswalk_id),
			[2, 3],
		);
		assert.match(
			db
				.prepare(
					"EXPLAIN QUERY PLAN SELECT * FROM area_hierarchy WHERE parent_version_id = 2",
				)
				.all()
				.map((row) => String(row.detail))
				.join("\n"),
			/crosswalk_edge_to \(to_version_id=\?/,
		);
		db.close();
		return rows;
	};
	assert.deepEqual(build(), build());
});
