import type { DatabaseSync } from "node:sqlite";
import {
	CARRYING_METHODS,
	buildStep,
	isExactMethod,
	readCrosswalks,
	reverseStep,
	weightTablesOf,
	type ConversionBasis,
	type CrosswalkRow,
	type Step,
} from "./crosswalkSteps.ts";

/**
 * The routes a value can take from one release to another: which crosswalks
 * join which releases, and every way of chaining them.
 */

/** One move between two releases, through every crosswalk that joins them. */
export type Hop = {
	fromRelease: number;
	toRelease: number;
	/** Crosswalk ids, in id order. */
	crosswalks: number[];
	/** True where the crosswalks are walked from their targets to their sources. */
	reversed: boolean;
	/** True where no crosswalk in the hop can split a value. */
	exact: boolean;
	/**
	 * True where the hop has only a publisher's membership lookup, which
	 * places each source area whole in one target although it may straddle
	 * several, such as the ONS LSOA to ward best-fit lookups. A hop that also
	 * has an overlap between the same releases splits by the overlap.
	 */
	bestFit?: boolean;
};

export type Route = Hop[];

type Release = { id: number; geography: string; release: string };

export type Router = {
	crosswalk(id: number): CrosswalkRow;
	release(id: number): Release;
	/** The hop through the crosswalks given, which must join the same releases. */
	hop(crosswalks: readonly number[], reversed?: boolean): Hop;
	step(hop: Hop, basis: ConversionBasis): Step;
	/**
	 * Whether the hop splits any area, loses part of one or leaves one it
	 * cannot carry. A hop whose methods could split may still carry every area
	 * whole, as the redrawn seats of 2022 are each inside one successor. A
	 * best-fit lookup counts as splitting, since it hides its straddlers.
	 */
	splits(hop: Hop): boolean;
	/**
	 * How many areas of the route's last release some area of its first can
	 * reach. A route can lose whole areas without splitting any,
	 * as the councils of Scotland are lost through a lookup of England and
	 * Wales.
	 */
	fills(route: Route): number;
	/** Every route of at most `maxHops` hops, shortest first. */
	routes(fromRelease: number, toRelease: number, maxHops?: number): Route[];
	/**
	 * The fewest hops any chain of crosswalks takes between the releases, or
	 * undefined where none joins them. It ignores the rules a route keeps, so a
	 * route may need more.
	 */
	fewestHops(fromRelease: number, toRelease: number): number | undefined;
};

const carries = (method: string) =>
	(CARRYING_METHODS as readonly string[]).includes(method);

export const routeKey = (route: Route) =>
	route
		.map((hop) => `${hop.reversed ? "~" : ""}${hop.crosswalks.join("+")}`)
		.join(">");

export const createRouter = (database: DatabaseSync): Router => {
	const weights = weightTablesOf(database);
	const crosswalks = new Map(
		readCrosswalks(database).map((row) => [row.id, row]),
	);
	const releases = new Map(
		(
			database
				.prepare("SELECT id, geography, release FROM area_release")
				.all() as Release[]
		).map((row) => [row.id, row]),
	);
	const crosswalk = (id: number) => {
		const row = crosswalks.get(id);
		if (!row) throw new Error(`No crosswalk ${id}`);
		return row;
	};
	const release = (id: number) => {
		const row = releases.get(id);
		if (!row) throw new Error(`No release ${id}`);
		return row;
	};
	const hop = (ids: readonly number[], reversed = false): Hop => {
		const rows = ids.map(crosswalk);
		const [first] = rows;
		if (!first) throw new Error("A hop needs a crosswalk");
		for (const row of rows) {
			if (
				row.fromRelease !== first.fromRelease ||
				row.toRelease !== first.toRelease
			)
				throw new Error(
					`Crosswalks ${first.slug} and ${row.slug} join different releases`,
				);
			if (!carries(row.method))
				throw new Error(
					`Crosswalk ${row.slug} (${row.method}) cannot carry a value`,
				);
			if (reversed && row.method !== "extent-continuity")
				throw new Error(
					`Crosswalk ${row.slug} (${row.method}) cannot be walked in reverse`,
				);
		}
		return {
			fromRelease: reversed ? first.toRelease : first.fromRelease,
			toRelease: reversed ? first.fromRelease : first.toRelease,
			crosswalks: [...ids].sort((a, b) => a - b),
			reversed,
			exact: rows.every((row) => isExactMethod(row.method)),
			bestFit: rows.every(
				(row) =>
					row.method === "official-lookup" &&
					row.purpose === "membership",
			),
		};
	};

	// Every hop out of each release: forwards through all the carrying
	// crosswalks of a pair of releases, and backwards through an
	// extent-continuity crosswalk where nothing runs forwards that way. A best
	// fit is never offered: the backtest shows it leaves a target short without
	// a flag, so it can only be walked by a hop that names it.
	const forward = new Map<string, number[]>();
	for (const row of crosswalks.values()) {
		if (!carries(row.method) || row.method === "best-fit") continue;
		const key = `${row.fromRelease}>${row.toRelease}`;
		const held = forward.get(key);
		if (held) held.push(row.id);
		else forward.set(key, [row.id]);
	}
	const outgoing = new Map<number, Hop[]>();
	const offer = (made: Hop) => {
		const held = outgoing.get(made.fromRelease);
		if (held) held.push(made);
		else outgoing.set(made.fromRelease, [made]);
	};
	for (const ids of forward.values()) offer(hop(ids));
	for (const [key, ids] of forward) {
		const [from, to] = key.split(">");
		if (forward.has(`${to}>${from}`)) continue;
		const identity = ids.filter(
			(id) => crosswalk(id).method === "extent-continuity",
		);
		if (identity.length > 0) offer(hop(identity, true));
	}

	const steps = new Map<string, Step>();
	const step = (made: Hop, basis: ConversionBasis) => {
		// Every edge of an exact hop carries the whole area or is ambiguous,
		// regardless of the weights stored for a basis.
		const key = `${routeKey([made])}:${made.exact ? "exact" : basis}`;
		const held = steps.get(key);
		if (held) return held;
		const built = buildStep(
			database,
			made.crosswalks.map(crosswalk),
			basis,
			weights,
		);
		const result = made.reversed ? reverseStep(built) : built;
		steps.set(key, result);
		return result;
	};

	const splitting = new Map<string, boolean>();
	const splits = (made: Hop) => {
		if (made.exact) return false;
		if (made.bestFit) return true;
		const key = routeKey([made]);
		let held = splitting.get(key);
		if (held === undefined) {
			// Judged on residents for every measure, so a route does not move with
			// the basis: an area is split on any basis if its residents are.
			const { edges, blocked } = step(made, "population");
			held =
				blocked.size > 0 ||
				[...edges.values()].some((from) =>
					from.some((edge) => edge.risk > 0 || edge.pruned > 0),
				);
			splitting.set(key, held);
		}
		return held;
	};

	const areasOf = database.prepare(
		"SELECT id FROM area_version WHERE release_id = ?",
	);
	// The areas reached by each start of a route, kept for one first release
	// at a time, as the routes from a release share most of their hops.
	let reachedFrom: number | undefined;
	const reached = new Map<string, ReadonlySet<number>>();
	const reach = (route: Route): ReadonlySet<number> => {
		const key = routeKey(route);
		let held = reached.get(key);
		if (!held) {
			const last = route.at(-1)!;
			// Judged on residents for every measure, as `splits` is.
			const { edges } = step(last, "population");
			const areas = new Set<number>();
			const before =
				route.length > 1
					? reach(route.slice(0, -1))
					: (areasOf.all(last.fromRelease) as { id: number }[]).map(
							({ id }) => id,
						);
			for (const area of before)
				for (const edge of edges.get(area) ?? []) areas.add(edge.to);
			reached.set(key, (held = areas));
		}
		return held;
	};
	const fills = (route: Route) => {
		const { fromRelease } = route[0]!;
		if (fromRelease !== reachedFrom) {
			reached.clear();
			reachedFrom = fromRelease;
		}
		return reach(route).size;
	};

	const routes = (fromRelease: number, toRelease: number, maxHops = 3) => {
		const found: Route[] = [];
		const target = release(toRelease).geography;
		const walk = (at: number, route: Route, left: Set<string>) => {
			if (at === toRelease) {
				if (route.length > 0) found.push(route);
				return;
			}
			if (route.length === maxHops) return;
			const here = release(at).geography;
			for (const next of outgoing.get(at) ?? []) {
				const there = release(next.toRelease).geography;
				// A route never returns to a release or to a geography it has
				// left, and leaves the target geography only by arriving.
				if (route.some((made) => made.fromRelease === next.toRelease))
					continue;
				if (there !== here && (left.has(there) || here === target))
					continue;
				walk(
					next.toRelease,
					[...route, next],
					there === here ? left : new Set([...left, here]),
				);
			}
		};
		walk(fromRelease, [], new Set());
		return found.sort(
			(a, b) =>
				a.length - b.length || routeKey(a).localeCompare(routeKey(b)),
		);
	};

	const fewestHops = (fromRelease: number, toRelease: number) => {
		const reached = new Set([fromRelease]);
		let frontier = [fromRelease];
		for (let hops = 0; frontier.length > 0; hops++) {
			if (frontier.includes(toRelease)) return hops;
			const next: number[] = [];
			for (const at of frontier)
				for (const edge of outgoing.get(at) ?? [])
					if (!reached.has(edge.toRelease)) {
						reached.add(edge.toRelease);
						next.push(edge.toRelease);
					}
			frontier = next;
		}
		return undefined;
	};

	return {
		crosswalk,
		release,
		hop,
		step,
		splits,
		fills,
		routes,
		fewestHops,
	};
};
