import type { DatabaseSync } from "node:sqlite";

/**
 * The hierarchy's links, read from the crosswalks: child_version_id,
 * parent_version_id, crosswalk_id, accuracy, and the child and parent
 * releases, which are the crosswalk's own. Steps that run before the view is
 * created read the links through this. It is plain SQL, so DuckDB runs it
 * over the Parquet tables too.
 */
export const HIERARCHY_LINKS_SQL = `SELECT e.from_version_id AS child_version_id,
		e.to_version_id AS parent_version_id, e.crosswalk_id,
		CASE WHEN c.method = 'clean-containment' THEN 'exact' ELSE 'approximate' END AS accuracy,
		c.from_release_id AS child_release_id, c.to_release_id AS parent_release_id
	FROM crosswalk_edge e JOIN crosswalk c ON c.id = e.crosswalk_id
	WHERE c.method IN ('clean-containment', 'geometric-containment', 'best-fit')
		OR (c.method = 'official-lookup' AND c.purpose = 'membership')`;

/**
 * Only crosswalks that explicitly describe membership or best fit. A view, not
 * a table: every link is already an edge, and the edge indexes serve both
 * directions. Filter on the release columns to read one pair of releases.
 */
export function writeAreaHierarchy(database: DatabaseSync) {
	database.exec(`CREATE VIEW area_hierarchy AS ${HIERARCHY_LINKS_SQL}`);
}
