import type { DatabaseSync } from "node:sqlite";
import { CENSUS_TABLES, type CaseHop } from "./backtestCases.ts";
import { MAX_CHAIN_HOPS } from "./chains.ts";
import { CONVERTED_PLAN, PERSONS, type PlanEntry } from "./convertedPlan.ts";
import { stepsOf, type Resolver } from "./pinnedRoutes.ts";
import { routeKey, type Route } from "./routes.ts";
import type { ConversionRule, MeasureRow } from "./rules.ts";
import { chooseBasis } from "./weightBasis.ts";

/**
 * The standard releases every measure is rebuilt on, and the plan that does it.
 *
 * Every published series of a measure that can be converted is offered each
 * standard release it is not already on. A route is kept only where it exists,
 * and the entry is dropped from the plan, with its reason, where it does not.
 * Whether a series then holds values on the target is the conversion's own
 * answer: a route that splits everything yields no value and is skipped as
 * `no-values`, not stored empty.
 *
 * The entries pinned in `convertedPlan.ts` take the place of a generated one
 * for the same source and target. They carry what a generated entry cannot
 * know: a note, a filter on the breakdowns kept, a route a reader checked.
 */

/** The latest release of each geography the atlas serves, as `geography:release`. */
export const STANDARD_RELEASES = [
	"localAuthority:2026-05-uk-bgc",
	"ward:2026-05-uk-bgc",
	"constituency:2024-07-uk-bgc",
	"lsoa:2021-12-ew-bgc-v5",
	"countyAndUnitaryAuthority:2025-12-uk-bgc",
	"itl3:2025-01-uk-bgc-v2",
	"itl2:2025-01-uk-bgc",
	"itl1:2025-01-uk-bgc",
] as const;

/**
 * The planned releases the atlas holds, as `geography:release`. Each is a
 * target of its own, never a standard release: series are converted onto it
 * so a reader can ask for the councils a made order creates, but nothing
 * defaults to it (see docs/planned-boundaries.md). A planned release holds
 * only the areas the order creates, so a measure with no route to it, such as
 * one published for counties alone, is skipped as `no-route`.
 */
export const plannedReleases = (database: DatabaseSync): string[] =>
	(
		database
			.prepare(
				`SELECT geography || ':' || release AS name FROM area_release
				WHERE planned ORDER BY geography, release`,
			)
			.all() as { name: string }[]
	).map((row) => row.name);

/**
 * The most crosswalks a route may chain. The longest standard route, small
 * areas to the latest authorities through every boundary change, takes seven.
 */
export const MAX_ROUTE_HOPS = 7;

/**
 * Datasets on old releases whose routes run past `MAX_ROUTE_HOPS`, as
 * `dataset|geography:release` to the hops allowed. The 2016 referendum
 * counting areas take a step for every authority release since, fourteen to
 * the latest authorities, counties and ITL3, and sixteen to ITL1.
 */
const LONG_ROUTES: Readonly<Record<string, number>> = {
	"brexit|localAuthority:2016-12-gb-bgc": 16,
};

const NATION_CENSUS_DATASETS = new Set<string>(
	CENSUS_TABLES.nations.map(({ dataset }) => dataset),
);
const NATION_CENSUS_TARGETS = [...STANDARD_RELEASES, "country:2025-12-uk-bgc"];

/** Why a published series is not offered a standard release at all. */
export type PlanSkipReason =
	/** The measure's rule is `refuse`. The reason is in `measure_conversion`. */
	| "refused-measure"
	/** No chain of crosswalks carries the source's release to the target. */
	| "no-route"
	/**
	 * Every value of the series, converted, was already held for its target
	 * area and period by a source ranked above it (see `betterRoute.ts`). The
	 * planner cannot know this, since it needs the quality of the converted
	 * series, so the converted-series stage records it.
	 */
	| "better-route";

export type PlanSkip = {
	dataset: string;
	measure: string;
	/** `geography:release` the series are published on. */
	source: string;
	target: string;
	reason: PlanSkipReason;
	series: number;
};

export type PublishedGroup = {
	dataset: string;
	measure: string;
	releaseId: number;
	series: number;
};

/** Every dataset, measure and release with published series, and how many. */
export const publishedGroups = (database: DatabaseSync): PublishedGroup[] =>
	database
		.prepare(
			`SELECT d.slug AS dataset, m.slug AS measure, s.release_id AS releaseId, count(*) AS series
			FROM series s
			JOIN dataset d ON d.id = s.dataset_id
			JOIN measure m ON m.id = s.measure_id
			WHERE s.method = 'published'
			GROUP BY d.slug, m.slug, s.release_id
			ORDER BY d.slug, m.slug, s.release_id`,
		)
		.all() as PublishedGroup[];

/**
 * The best route of those found: the fewest hops through a best-fit
 * membership lookup, then the fewest hops that can split a value, then the
 * fewest hops, then the order of their keys, so the choice never moves. A
 * best-fit lookup is taken only where no route avoids it: it places a
 * straddling area whole in one target, and LSOAs nest in authorities, so a
 * route through the LSOA to ward lookup reaches an authority no better and
 * drops those whose small wards no LSOA is fitted to.
 */
export const bestRoute = (routes: readonly Route[]): Route | undefined =>
	[...routes].sort(
		(a, b) =>
			a.filter((hop) => hop.bestFit).length -
				b.filter((hop) => hop.bestFit).length ||
			a.filter((hop) => !hop.exact).length -
				b.filter((hop) => !hop.exact).length ||
			a.length - b.length ||
			routeKey(a).localeCompare(routeKey(b)),
	)[0];

const caseHops = (resolver: Resolver, route: Route): CaseHop[] =>
	route.map((hop) => ({
		crosswalks: hop.crosswalks.map(
			(id) => resolver.router.crosswalk(id).slug,
		),
		...(hop.reversed ? { reversed: true } : {}),
	}));

export type StandardPlan = {
	entries: PlanEntry[];
	skips: PlanSkip[];
};

export const planStandardReleases = (
	database: DatabaseSync,
	resolver: Resolver,
	measures: ReadonlyMap<
		string,
		{ measure: MeasureRow; rule: ConversionRule }
	>,
	pinned: readonly PlanEntry[] = CONVERTED_PLAN,
	targets: readonly string[] = STANDARD_RELEASES,
	/**
	 * Hops allowed beyond the standard limit, as a planned release lies one
	 * crosswalk past the release it is based on.
	 */
	extraHops = 0,
): StandardPlan => {
	const entries = new Map<string, PlanEntry>();
	const skips: PlanSkip[] = [];
	const releaseName = (id: number) => {
		const { geography, release } = resolver.router.release(id);
		return `${geography}:${release}`;
	};
	const found = new Map<string, Route | undefined>();
	const routeBetween = (from: number, to: number, maxHops: number) => {
		const key = `${from}>${to}|${maxHops}`;
		if (!found.has(key))
			found.set(
				key,
				bestRoute(resolver.router.routes(from, to, maxHops)),
			);
		return found.get(key);
	};
	const pins = new Map(
		pinned.map((entry) => [
			`${entry.source.dataset}|${entry.source.measure}|${entry.source.release}|${entry.target}`,
			entry,
		]),
	);

	for (const group of publishedGroups(database)) {
		const ruled = measures.get(group.measure);
		if (!ruled) throw new Error(`No measure ${group.measure}`);
		const source = releaseName(group.releaseId);
		// The eleven unchanged NI districts need eight steps from 2021 to 2026.
		const maxHops =
			extraHops +
			(LONG_ROUTES[`${group.dataset}|${source}`] ??
				(NATION_CENSUS_DATASETS.has(group.dataset) &&
				source === "localAuthority:2021-12-uk-bgc"
					? 8
					: MAX_ROUTE_HOPS));
		const groupTargets =
			targets === STANDARD_RELEASES &&
			NATION_CENSUS_DATASETS.has(group.dataset)
				? NATION_CENSUS_TARGETS
				: targets;
		for (const target of groupTargets) {
			if (target === source) continue;
			const skip = (reason: PlanSkipReason) =>
				skips.push({
					dataset: group.dataset,
					measure: group.measure,
					source,
					target,
					reason,
					series: group.series,
				});
			if (ruled.rule.rule === "refuse") {
				skip("refused-measure");
				continue;
			}
			const pin = pins.get(
				`${group.dataset}|${group.measure}|${source}|${target}`,
			);
			const route = pin
				? undefined
				: routeBetween(
						group.releaseId,
						resolver.releaseId(target),
						maxHops,
					);
			if (!pin && !route) {
				skip("no-route");
				continue;
			}
			const hops = pin ? pin.route : caseHops(resolver, route!);
			const entry: PlanEntry = {
				id:
					pin?.id ??
					`${group.dataset}/${group.measure}@${source}>${target}`,
				source: {
					dataset: group.dataset,
					measure: group.measure,
					release: source,
				},
				target,
				route: hops,
				basis:
					pin?.basis ??
					chooseBasis(ruled.measure, (basis) =>
						stepsOf(resolver, hops, basis, group.releaseId),
					),
				members: pin?.members,
				estimates: pin?.estimates,
				note: pin?.note,
			};
			entries.set(entry.id, entry);
		}
	}
	return { entries: [...entries.values()], skips };
};

/**
 * The datasets of mid-year population estimates, finest areas first, each on
 * the release it is published on: the small areas of each nation (LSOAs and
 * the data zones of Scotland and Northern Ireland), then wards, councils and
 * constituencies. Deprivation indices hold population as a denominator, for
 * one year each, and are not offered.
 */
export const POPULATION_DATASETS = [
	"population-lsoa",
	"population-data-zone-scotland",
	"population-data-zone-ni",
	"population",
	"population-council-scotland",
	"population-district-ni",
	"population-uk",
	"population-constituency",
] as const;

/** The small-area datasets, which publish the total of persons alone. */
const SMALL_AREA_POPULATION: ReadonlySet<string> = new Set([
	"population-lsoa",
	"population-data-zone-scotland",
	"population-data-zone-ni",
]);

/**
 * The datasets that publish single years of age by sex and no total, and no
 * finer figure beside them for the whole of their nation. Each standard
 * release holds them as converted series by age and sex, which the default
 * view does not rank (it takes the series with no age member), so their total
 * is also planned there. They come after every finer dataset in
 * `POPULATION_DATASETS`, so the total only fills the years and areas that none
 * of those reaches.
 */
export const STANDARD_TOTAL_DATASETS = [
	"population-council-scotland",
	"population-district-ni",
] as const;

/** The geographies a population total is converted onto, on every release. */
export const POPULATION_GEOGRAPHIES = [
	"localAuthority",
	"ward",
	"constituency",
] as const;

/**
 * Every year of mid-year population on every published release of the
 * geographies above, as a total of persons of all ages. A planned release gets
 * the population by age and sex from `planStandardReleases`, as a standard
 * release does, so it is not offered here.
 *
 * Each standard release already gets the population by age and sex from
 * `planStandardReleases`, so it is left out, except for the datasets in
 * `standardTotals`, which also get their total there. Every other release gets
 * the total alone: the breakdown on every release would multiply the atlas by
 * the 91 ages for little use. A route may chain as many crosswalks as a chain
 * of the oldest release does (`MAX_CHAIN_HOPS`), and the total is split on
 * population, the one basis a population split is backtested on.
 *
 * Every dataset is offered every target it has a route to, finest first.
 * Which one keeps a value is decided after conversion, for each target area
 * and period (`keepUnclaimed`), because only then is it known which areas a
 * route reaches: LSOAs reach every year of the 2011 wards but only the wards
 * whose LSOAs still nest in them, and the ward estimates fill most of the
 * rest.
 */
export const planPopulationReleases = (
	database: DatabaseSync,
	resolver: Resolver,
	datasets: readonly string[] = POPULATION_DATASETS,
	exclude: readonly string[] = STANDARD_RELEASES,
	standardTotals: readonly string[] = STANDARD_TOTAL_DATASETS,
): StandardPlan => {
	const entries: PlanEntry[] = [];
	const skips: PlanSkip[] = [];
	const allTargets = (
		database
			.prepare(
				`SELECT geography || ':' || release AS name FROM area_release
				WHERE geography IN (${POPULATION_GEOGRAPHIES.map(() => "?").join(", ")})
					AND NOT planned
				ORDER BY geography, release`,
			)
			.all(...POPULATION_GEOGRAPHIES) as { name: string }[]
	).map((row) => row.name);
	const targets = allTargets.filter((name) => !exclude.includes(name));
	const groups = publishedGroups(database)
		.filter(
			(group) =>
				group.measure === "population" &&
				datasets.includes(group.dataset),
		)
		.sort(
			(a, b) =>
				datasets.indexOf(a.dataset) - datasets.indexOf(b.dataset) ||
				a.releaseId - b.releaseId,
		);
	for (const group of groups) {
		const { geography, release } = resolver.router.release(group.releaseId);
		const source = `${geography}:${release}`;
		for (const target of standardTotals.includes(group.dataset)
			? allTargets
			: targets) {
			if (target === source) continue;
			const skip = (reason: PlanSkipReason) =>
				skips.push({
					dataset: group.dataset,
					measure: group.measure,
					source,
					target,
					reason,
					series: group.series,
				});
			const route = bestRoute(
				resolver.router.routes(
					group.releaseId,
					resolver.releaseId(target),
					MAX_CHAIN_HOPS,
				),
			);
			if (!route) {
				skip("no-route");
				continue;
			}
			entries.push({
				id: `${group.dataset}/${group.measure}@${source}>${target}#total`,
				source: {
					dataset: group.dataset,
					measure: group.measure,
					release: source,
				},
				target,
				route: caseHops(resolver, route),
				basis: "population",
				members: PERSONS,
				estimates: true,
				total: true,
				note: SMALL_AREA_POPULATION.has(group.dataset)
					? "Persons of all ages, the published small-area total, converted."
					: "Persons of all ages, the sum of the single years of age, converted.",
			});
		}
	}
	return { entries, skips };
};
