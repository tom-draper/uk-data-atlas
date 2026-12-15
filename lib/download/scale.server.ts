import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const SQLITE = join(process.cwd(), "data/build/modules/sqlite");

/** How much the module build on this machine holds, counted from its files. */
export interface ReleaseScale {
	/** Observations across every theme module. */
	values: number;
	/** Series stored on the boundaries their publisher used. */
	published: number;
	/** Series moved onto another release through a crosswalk. */
	converted: number;
	/** Series estimated by a model, such as notional election results. */
	modelled: number;
	/** Boundary releases with areas, planned ones left out. */
	boundaryReleases: number;
	/** Reference years of the oldest and newest boundary release. */
	firstYear: number;
	lastYear: number;
	/** Area versions across every boundary release. */
	areaVersions: number;
	crosswalks: number;
}

const count = (db: DatabaseSync, sql: string): number =>
	Number((db.prepare(sql).get() as { n: number } | undefined)?.n ?? 0);

/**
 * Counts from the SQLite module build, or null when there is no build here,
 * so the page shows only figures read from the release itself.
 */
export const readReleaseScale = (): ReleaseScale | null => {
	const core = join(SQLITE, "atlas-core.sqlite");
	if (!existsSync(core)) return null;
	try {
		const db = new DatabaseSync(core, { readOnly: true });
		const releases = db
			.prepare(
				"SELECT count(*) AS n, min(reference_year) AS first, max(reference_year) AS last FROM area_release WHERE planned = 0",
			)
			.get() as { n: number; first: number; last: number };
		const scale: ReleaseScale = {
			values: 0,
			published: 0,
			converted: 0,
			modelled: 0,
			boundaryReleases: releases.n,
			firstYear: releases.first,
			lastYear: releases.last,
			areaVersions: count(db, "SELECT count(*) AS n FROM area_version"),
			crosswalks: count(db, "SELECT count(*) AS n FROM crosswalk"),
		};
		db.close();
		for (const file of readdirSync(SQLITE)) {
			if (!file.endsWith(".sqlite") || file === "atlas-core.sqlite")
				continue;
			const module = new DatabaseSync(join(SQLITE, file), {
				readOnly: true,
			});
			const hasSeries = module
				.prepare(
					"SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'series'",
				)
				.get();
			if (hasSeries) {
				const methods = module
					.prepare(
						"SELECT method, count(*) AS n FROM series GROUP BY method",
					)
					.all() as { method: string; n: number }[];
				for (const { method, n } of methods)
					if (
						method === "published" ||
						method === "converted" ||
						method === "modelled"
					)
						scale[method] += n;
				scale.values += count(
					module,
					"SELECT count(*) AS n FROM observation",
				);
			}
			module.close();
		}
		return scale;
	} catch {
		return null;
	}
};
