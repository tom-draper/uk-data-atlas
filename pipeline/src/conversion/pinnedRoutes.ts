import type { DatabaseSync } from "node:sqlite";
import type { CaseHop } from "./backtestCases.ts";
import type { ConversionBasis, Step } from "./crosswalkSteps.ts";
import { createRouter, type Router } from "./routes.ts";
import {
	nationOf,
	releaseNationsOf,
	type Nation,
} from "../storage/seriesCoverage.ts";

/**
 * Routes pinned by slug: the releases and crosswalks a backtest case or a
 * converted series names, resolved against a database.
 */

export type Resolver = {
	router: Router;
	releaseId(release: string): number;
	crosswalkId(slug: string): number;
	/**
	 * The areas of release `from` in a nation that release `to` does not
	 * cover, as Scottish councils are for a release of England and Wales.
	 */
	outside(from: number, to: number): ReadonlySet<number>;
	/**
	 * The residents of each area of a release. Where the release holds none
	 * for an area, those of the same area on the release nearest in year that
	 * does, since only how areas compare matters to a weight.
	 */
	populations(release: number): ReadonlyMap<number, number>;
};

const NONE: ReadonlySet<number> = new Set();

export const createResolver = (database: DatabaseSync): Resolver => {
	const release = database.prepare(
		"SELECT id FROM area_release WHERE geography = ? AND release = ?",
	);
	const crosswalk = database.prepare(
		"SELECT id FROM crosswalk WHERE slug = ?",
	);
	const areas = database.prepare(
		"SELECT v.id, a.code FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.release_id = ?",
	);
	let releaseNations: Map<number, Nation[]> | undefined;
	const outside = new Map<string, ReadonlySet<number>>();
	const populations = new Map<number, ReadonlyMap<number, number>>();
	const population = database.prepare(
		`SELECT v.id AS id, COALESCE(v.population, (
			SELECT o.population FROM area_version o
			JOIN area_release r ON r.id = o.release_id
			WHERE o.area_id = v.area_id AND o.population > 0
			ORDER BY ABS(r.reference_year - here.reference_year), o.release_id
			LIMIT 1)) AS population
		FROM area_version v JOIN area_release here ON here.id = v.release_id
		WHERE v.release_id = ?`,
	);
	return {
		router: createRouter(database),
		releaseId(key) {
			const [geography, name] = key.split(":");
			const row = release.get(geography!, name!) as
				{ id: number } | undefined;
			if (!row) throw new Error(`No release ${key}`);
			return row.id;
		},
		crosswalkId(slug) {
			const row = crosswalk.get(slug) as { id: number } | undefined;
			if (!row) throw new Error(`No crosswalk ${slug}`);
			return row.id;
		},
		outside(from, to) {
			const key = `${from}>${to}`;
			const known = outside.get(key);
			if (known) return known;
			releaseNations ??= releaseNationsOf(database);
			const covered = releaseNations.get(to) ?? [];
			const fromNations = releaseNations.get(from) ?? [];
			let found = NONE;
			// A release with no recorded nations is taken to cover them all, and
			// an area of no known nation is kept.
			if (
				covered.length > 0 &&
				fromNations.some((nation) => !covered.includes(nation))
			) {
				const set = new Set<number>();
				for (const row of areas.iterate(from) as Iterable<{
					id: number;
					code: string;
				}>) {
					const nation = nationOf(row.code, fromNations);
					if (nation !== "?" && !covered.includes(nation))
						set.add(row.id);
				}
				found = set;
			}
			outside.set(key, found);
			return found;
		},
		populations(release) {
			let held = populations.get(release);
			if (!held) {
				const found = new Map<number, number>();
				for (const row of population.iterate(release) as Iterable<{
					id: number;
					population: number | null;
				}>)
					if (row.population !== null && row.population > 0)
						found.set(row.id, row.population);
				populations.set(release, (held = found));
			}
			return held;
		},
	};
};

/** The steps of a pinned route, which must start at `from` and join end to end. */
export const stepsOf = (
	resolver: Resolver,
	hops: readonly CaseHop[],
	basis: ConversionBasis,
	from: number,
): Step[] => {
	let at = from;
	return hops.map((hop) => {
		const made = resolver.router.hop(
			hop.crosswalks.map(resolver.crosswalkId),
			hop.reversed,
		);
		if (made.fromRelease !== at)
			throw new Error(
				`Hop ${hop.crosswalks.join(", ")} does not start where the route has reached`,
			);
		at = made.toRelease;
		return resolver.router.step(made, basis);
	});
};
