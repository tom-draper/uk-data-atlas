import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { quantile } from "./backtest.ts";
import {
	BETTER_ROUTE,
	chooseRoutes,
	keepUnclaimed,
	wholeValues,
	type ClaimedObservations,
	type RouteCandidate,
} from "./betterRoute.ts";
import {
	convertEntry,
	createConversionObservationReader,
	readErrorFactors,
	STATUS_ESTIMATED,
	type ConvertedSeries,
	type SkipReason,
} from "./convertSeries.ts";
import type { PlanEntry } from "./convertedPlan.ts";
import {
	conversionBacktestPath,
	convertedSeriesPath,
	convertedSeriesSummaryPath,
} from "./paths.ts";
import { createResolver, type Resolver } from "./pinnedRoutes.ts";
import { conversionRules, readMeasures } from "./rules.ts";
import { openConversionSource } from "./runConversionBacktest.ts";
import {
	planPopulationReleases,
	plannedReleases,
	type PublishedGroup,
	planStandardReleases,
	type PlanSkip,
} from "./standardPlan.ts";
import { areaNamer, type SeriesRow } from "./seriesValues.ts";
import { BACKTEST_TABLES, number, percent, table } from "./storeBacktest.ts";
import {
	openConvertedWriter,
	writeMeasureConversions,
	writeSkips,
	type RuledMeasure,
	type SkipRow,
} from "./storeConverted.ts";

/** What one plan entry came to, for the summary the accuracy report quotes. */
export type EntrySummary = {
	entry: PlanEntry;
	series: number;
	periods: number;
	regrouped: number;
	estimated: number;
	gaps: Record<string, number>;
	/** Half the width of each estimated value's bounds, over the value. */
	halfWidths: number[];
	/** Source areas whose value no crosswalk carried. */
	notCarried: Set<number>;
	sourceCheck?: { compared: number; maxDifference: number };
	/** The exact share and coverage of each series stored. */
	exactShares: number[];
	coverages: number[];
};

/** A published series left out of the standard releases, and the plan entry's target. */
export type Skip = {
	dataset: string;
	measure: string;
	source: string;
	target: string;
	reason: PlanSkip["reason"] | SkipReason;
	series: number;
};

const summarise = (
	summary: EntrySummary,
	converted: ConvertedSeries,
): EntrySummary => {
	summary.series += 1;
	summary.exactShares.push(converted.quality.exactShare);
	summary.coverages.push(converted.quality.coverage);
	summary.periods = Math.max(summary.periods, converted.periods);
	for (const o of converted.observations)
		if (o.status === STATUS_ESTIMATED) {
			summary.estimated += 1;
			if (o.value > 0)
				summary.halfWidths.push((o.upper! - o.lower!) / 2 / o.value);
		} else summary.regrouped += 1;
	for (const gap of converted.gaps) {
		summary.gaps[gap.reason] = (summary.gaps[gap.reason] ?? 0) + 1;
		if (gap.reason === "not-carried") summary.notCarried.add(gap.area);
	}
	if (converted.sourceCheck) {
		const check = (summary.sourceCheck ??= {
			compared: 0,
			maxDifference: 0,
		});
		check.compared += converted.sourceCheck.compared;
		check.maxDifference = Math.max(
			check.maxDifference,
			converted.sourceCheck.maxDifference,
		);
	}
	return summary;
};

/** The most area names a row of the summary lists. */
const NAMES_SHOWN = 6;

const SHARE_BANDS: readonly [string, (value: number) => boolean][] = [
	["1 (every value regrouped whole)", (v) => v >= 1],
	["0.99 to under 1", (v) => v >= 0.99],
	["0.9 to under 0.99", (v) => v >= 0.9],
	["0.5 to under 0.9", (v) => v >= 0.5],
	["under 0.5", () => true],
];

const COVERAGE_BANDS: readonly [string, (value: number) => boolean][] = [
	["1 (every target holds a value)", (v) => v >= 1],
	["0.9 to under 1", (v) => v >= 0.9],
	["0.5 to under 0.9", (v) => v >= 0.5],
	["under 0.5", () => true],
];

/** How many of the values fall in each band, the first band that holds taking it. */
const bandCounts = (
	values: readonly number[],
	bands: readonly [string, (value: number) => boolean][],
) => {
	const counts = bands.map(() => 0);
	for (const value of values)
		counts[bands.findIndex(([, in_]) => in_(value))]! += 1;
	return bands.map(([label], index) => [label, number(counts[index]!)]);
};

/** The skips of one reason, summed over datasets and measures. */
const skipTotals = (skips: readonly Skip[]) => {
	const totals = new Map<string, number>();
	for (const skip of skips)
		totals.set(skip.reason, (totals.get(skip.reason) ?? 0) + skip.series);
	return [...totals].sort(([a], [b]) => a.localeCompare(b));
};

export const convertedMarkdown = (
	summaries: readonly EntrySummary[],
	rules: readonly RuledMeasure[],
	nameOf: (area: number) => string,
	skips: readonly Skip[] = [],
) => {
	const gapsOf = (summary: EntrySummary) =>
		Object.entries(summary.gaps)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([reason, values]) => `${reason} ${number(values)}`)
			.join(", ");
	const estimated = summaries.filter((summary) => summary.estimated > 0);
	const notCarried = summaries.filter((summary) => summary.notCarried.size);
	const checked = summaries.filter((summary) => summary.sourceCheck);
	const refused = rules.filter(
		({ rule }) => rule.rule === "refuse" || rule.rule === "carry",
	);
	const reasons = new Map<string, string[]>();
	for (const { measure, rule } of refused)
		reasons.set(rule.reason, [
			...(reasons.get(rule.reason) ?? []),
			measure.slug,
		]);
	return [
		"<!-- Written by the converted-series stage. Do not edit. -->",
		"",
		"## Converted series",
		"",
		table(
			[
				"Series",
				"From",
				"Onto",
				"Series",
				"Periods",
				"Regrouped values",
				"Estimated values",
				"Gaps",
			],
			summaries.map((summary) => [
				`${summary.entry.source.dataset} / ${summary.entry.source.measure}`,
				summary.entry.source.release,
				summary.entry.target,
				number(summary.series),
				number(summary.periods),
				number(summary.regrouped),
				number(summary.estimated),
				gapsOf(summary),
			]),
		),
		"",
		"## Quality of the converted series",
		"",
		table(
			["Exact share", "Series"],
			bandCounts(
				summaries.flatMap((summary) => summary.exactShares),
				SHARE_BANDS,
			),
		),
		"",
		table(
			["Coverage", "Series"],
			bandCounts(
				summaries.flatMap((summary) => summary.coverages),
				COVERAGE_BANDS,
			),
		),
		"",
		"## Published series left out",
		"",
		table(
			["Reason", "Series"],
			skipTotals(skips).map(([reason, series]) => [
				reason,
				number(series),
			]),
		),
		"",
		"## Bounds of the estimated values",
		"",
		table(
			[
				"Series",
				"Estimated values",
				"Median half width",
				"p95 half width",
				"Widest",
			],
			estimated.map((summary) => {
				const sorted = summary.halfWidths.sort((a, b) => a - b);
				return [
					summary.entry.id,
					number(summary.estimated),
					percent(quantile(sorted, 0.5), 3),
					percent(quantile(sorted, 0.95), 3),
					percent(sorted.at(-1) ?? null, 2),
				];
			}),
		),
		"",
		"## Source values no crosswalk carries",
		"",
		table(
			["Series", "Areas", "Names"],
			notCarried.map((summary) => {
				const names = [...summary.notCarried].map(nameOf).sort();
				return [
					summary.entry.id,
					number(names.length),
					names.length > NAMES_SHOWN
						? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${number(names.length - NAMES_SHOWN)} more`
						: names.join(", "),
				];
			}),
		),
		"",
		"## Ratios rebuilt on their source areas, against the published ratio",
		"",
		table(
			["Series", "Compared", "Largest difference"],
			checked.map((summary) => [
				summary.entry.id,
				number(summary.sourceCheck!.compared),
				summary.sourceCheck!.maxDifference.toFixed(4),
			]),
		),
		"",
		"## Measure rules",
		"",
		table(
			["Rule", "Measures"],
			["sum", "rebuild", "carry", "refuse"].map((name) => [
				name,
				number(rules.filter(({ rule }) => rule.rule === name).length),
			]),
		),
		"",
		table(
			["Not combined because", "Measures"],
			[...reasons].map(([reason, measures]) => [
				reason,
				`${number(measures.length)}: ${measures.join(", ")}`,
			]),
		),
		"",
	].join("\n");
};

const skipRows = (
	database: DatabaseSync,
	resolver: Resolver,
	skips: readonly Skip[],
): SkipRow[] => {
	const dataset = database.prepare("SELECT id FROM dataset WHERE slug = ?");
	const measure = database.prepare("SELECT id FROM measure WHERE slug = ?");
	const idOf = (
		statement: ReturnType<DatabaseSync["prepare"]>,
		slug: string,
	) => (statement.get(slug) as { id: number }).id;
	return skips.map((skip) => ({
		datasetId: idOf(dataset, skip.dataset),
		measureId: idOf(measure, skip.measure),
		sourceReleaseId: resolver.releaseId(skip.source),
		targetReleaseId: resolver.releaseId(skip.target),
		reason: skip.reason,
		series: skip.series,
	}));
};

export const buildConvertedSeries = (
	root: string,
	onEntry?: (summary: EntrySummary, milliseconds: number) => void,
) => {
	const backtestPath = conversionBacktestPath(root);
	if (!existsSync(backtestPath)) throw new Error(`Missing ${backtestPath}`);
	const database = openConversionSource(root);
	const backtest = new DatabaseSync(backtestPath, { readOnly: true });
	const output = convertedSeriesPath(root);
	const writer = openConvertedWriter(output);
	try {
		const rules = conversionRules(readMeasures(database));
		const resolver = createResolver(database);
		const measures = new Map(
			rules.map((ruled) => [ruled.measure.slug, ruled]),
		);
		const observations = createConversionObservationReader(database);
		const readAreas = ({ dataset, measure, releaseId }: PublishedGroup) =>
			observations.publishedAreas(dataset, measure, releaseId);
		const standard = planStandardReleases(
			database,
			resolver,
			measures,
			undefined,
			undefined,
			0,
			readAreas,
		);
		// No pinned entry targets a planned release.
		const planned = planStandardReleases(
			database,
			resolver,
			measures,
			[],
			plannedReleases(database),
			1,
			readAreas,
		);
		const population = planPopulationReleases(database, resolver);
		const entries = [
			...standard.entries,
			// A planned release holds only the areas its order creates.
			...planned.entries.map((entry) => ({
				...entry,
				partialTarget: true as const,
			})),
			...population.entries,
		];
		const planSkips = [
			...standard.skips,
			...planned.skips,
			...population.skips,
		];
		const skipped = new Map<string, Skip>();
		const addSkip = (skip: Omit<Skip, "series">, series = 1) => {
			const key = JSON.stringify(skip);
			const known = skipped.get(key);
			if (known) known.series += series;
			else skipped.set(key, { ...skip, series });
		};
		for (const { series, ...skip } of planSkips) addSkip(skip, series);
		const context = {
			database,
			resolver,
			observations,
			rules: new Map(
				rules.map(({ measure, rule }) => [measure.slug, rule]),
			),
			factors: readErrorFactors(backtest),
			skipped: (
				entry: PlanEntry,
				source: SeriesRow,
				reason: SkipReason,
			) =>
				addSkip({
					dataset: source.dataset,
					measure: source.measure,
					source: entry.source.release,
					target: entry.target,
					reason,
				}),
		};
		const summaries: EntrySummary[] = [];
		const summaryOf = (entry: PlanEntry): EntrySummary => ({
			entry,
			series: 0,
			periods: 0,
			regrouped: 0,
			estimated: 0,
			gaps: {},
			halfWidths: [],
			notCarried: new Set(),
			exactShares: [],
			coverages: [],
		});
		// Entries for one dataset, measure and target, from different source
		// releases, can reach the same area and period. Their series are
		// converted together and one value is kept for each of them.
		const targets = new Map<string, PlanEntry[]>();
		// The population datasets are planned finest first and converted in
		// that order, so on each target a coarser dataset keeps only the areas
		// and periods the finer ones did not reach, except where an entry keeps
		// its whole values first.
		const populationEntries = new Set(population.entries);
		const populationClaims = new Map<string, ClaimedObservations>();
		// An entry that keeps its whole values before finer sources is converted
		// ahead of them, so they can leave those areas and periods to it.
		const early = new Map<PlanEntry, ConvertedSeries[]>();
		const reserved = new Map<string, ClaimedObservations>();
		for (const entry of population.entries) {
			if (!entry.wholeFirst) continue;
			if (reserved.has(entry.target))
				throw new Error(
					`Two entries keep their whole values first on ${entry.target}`,
				);
			const series = [...convertEntry(context, entry)];
			early.set(entry, series);
			reserved.set(entry.target, wholeValues(series));
		}
		const convert = (entry: PlanEntry) =>
			early.get(entry) ?? convertEntry(context, entry);
		const unclaimed = (
			entry: PlanEntry,
			series: ConvertedSeries,
		): ConvertedSeries | null => {
			if (!populationEntries.has(entry)) return series;
			let claimed = populationClaims.get(entry.target);
			if (!claimed)
				populationClaims.set(entry.target, (claimed = new Map()));
			const left = keepUnclaimed(
				series,
				claimed,
				entry.wholeFirst ? undefined : reserved.get(entry.target),
			);
			if (left === null) {
				const input = series.inputs[0]!.series;
				addSkip({
					dataset: input.dataset,
					measure: input.measure,
					source: entry.source.release,
					target: entry.target,
					reason: BETTER_ROUTE,
				});
			}
			return left;
		};
		for (const entry of entries) {
			const key = `${entry.source.dataset}|${entry.source.measure}|${entry.target}`;
			const held = targets.get(key);
			if (held) held.push(entry);
			else targets.set(key, [entry]);
		}
		for (const bucket of targets.values()) {
			if (bucket.length === 1) {
				const entry = bucket[0]!;
				const started = performance.now();
				const summary = summaryOf(entry);
				for (const converted of convert(entry)) {
					const left = unclaimed(entry, converted);
					if (left === null) continue;
					writer.add(left);
					summarise(summary, left);
				}
				summaries.push(summary);
				onEntry?.(summary, performance.now() - started);
				continue;
			}
			const started = performance.now();
			const candidates: RouteCandidate[] = [];
			const entryOf = new Map<string, PlanEntry>();
			for (const entry of bucket)
				for (const series of convert(entry)) {
					const source = resolver.router.release(
						series.inputs[0]!.series.releaseId,
					);
					entryOf.set(series.key, entry);
					candidates.push({
						series,
						sourceGeography: source.geography,
						sourceRelease: source.release,
						targetGeography: resolver.router.release(
							series.releaseId,
						).geography,
					});
				}
			const { kept, dropped } = chooseRoutes(candidates);
			for (const series of dropped) {
				const input = series.inputs[0]!.series;
				addSkip({
					dataset: input.dataset,
					measure: input.measure,
					source: entryOf.get(series.key)!.source.release,
					target: entryOf.get(series.key)!.target,
					reason: BETTER_ROUTE,
				});
			}
			const elapsed = (performance.now() - started) / bucket.length;
			for (const entry of bucket) {
				const summary = summaryOf(entry);
				for (const converted of kept)
					if (entryOf.get(converted.key) === entry) {
						const left = unclaimed(entry, converted);
						if (left === null) continue;
						writer.add(left);
						summarise(summary, left);
					}
				summaries.push(summary);
				onEntry?.(summary, elapsed);
			}
		}
		writeMeasureConversions(writer.database, rules);
		writeSkips(
			writer.database,
			skipRows(database, resolver, [...skipped.values()]),
		);
		// The backtest the bounds came from travels with the series.
		writer.database.exec("COMMIT");
		writer.database
			.prepare("ATTACH DATABASE ? AS backtest")
			.run(`file:${backtestPath}?mode=ro`);
		writer.database.exec("BEGIN");
		for (const name of BACKTEST_TABLES)
			writer.database.exec(
				`INSERT INTO main.${name} SELECT * FROM backtest.${name}`,
			);
		writer.database.exec("COMMIT; DETACH DATABASE backtest; BEGIN");
		writer.finish();
		const namer = areaNamer(database);
		const summaryPath = convertedSeriesSummaryPath(root);
		mkdirSync(dirname(summaryPath), { recursive: true });
		writeFileSync(
			summaryPath,
			convertedMarkdown(
				summaries,
				rules,
				(area) => {
					const { code, name } = namer(area);
					return `${name} (${code})`;
				},
				[...skipped.values()],
			),
		);
		return { summaries, skips: [...skipped.values()], output };
	} catch (error) {
		writer.abandon();
		throw error;
	} finally {
		backtest.close();
		database.close();
	}
};
