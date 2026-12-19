import type { DatabaseSync } from "node:sqlite";
import { populationClassOf } from "./backtestCases.ts";
import {
	convertObservations,
	convertObservationSums,
	convertProxyWeightedMeans,
	convertWeightedMeans,
	isRegrouped,
	type AreaValues,
	type CarriedValue,
	type ConvertedValues,
	type GapReason,
} from "./convert.ts";
import type { PlanEntry } from "./convertedPlan.ts";
import type { ConversionBasis, Step } from "./crosswalkSteps.ts";
import { boundsOf } from "./errorModel.ts";
import { stepsOf, type Resolver } from "./pinnedRoutes.ts";
import { ABSENT_AS_ZERO, type ConversionRule } from "./rules.ts";
import {
	membersOfKey,
	publishedSeries,
	type PeriodRow,
	type SeriesRow,
} from "./seriesValues.ts";

/**
 * Builds the converted series of one plan entry.
 *
 * A value that only regrouped whole areas is kept as `derived`, with no
 * bounds, because nothing was estimated. A value that passed through a split
 * is kept as `estimated`, with bounds, only where the plan asks for estimates,
 * the measure's split has been backtested on the basis used, the series is a
 * total and the split's method has a measured error. Every other target is a
 * gap with its reason. A converted value never takes the status `observed`.
 */

/** `status.id` of a value that regrouped whole areas. */
export const STATUS_DERIVED = 6;
/** `status.id` of a value that passed through a split. */
export const STATUS_ESTIMATED = 2;
const STATUS_OBSERVED = 1;
/** How far from 1 a share carried through exact edges may be from rounding. */
const WHOLE_TOLERANCE = 1e-9;

export type SeriesGapReason =
	| GapReason
	/** The value passed through a split that is not estimated. */
	| "unmeasured-split"
	/** A source area's value that no crosswalk on the route carries anywhere. */
	| "not-carried"
	/** A rebuilt ratio or mean whose converted denominator or weight is not above zero. */
	| "no-denominator"
	/** The area and period hold a value from a better route, so this series' own is not stored. */
	| "better-route"
	/**
	 * A carried measure, where the target is not the whole of one source area:
	 * it takes more than one, or part of one, and the measure cannot be combined.
	 */
	| "not-combinable";

export type ConvertedObservation = {
	area: number;
	period: number;
	value: number;
	status: typeof STATUS_DERIVED | typeof STATUS_ESTIMATED;
	lower: number | null;
	upper: number | null;
	/**
	 * How much of `value` took a split or a pruned pair on its way. Absent
	 * for a regrouped value, which took none.
	 */
	estimated?: number;
};

/**
 * How far a converted series can be trusted to be a regrouping of what was
 * published, rather than an estimate or a partial cover.
 */
export type Quality = {
	/**
	 * The share of the series' value, summed over every value it holds, that
	 * reached its area by regrouping whole source areas. 1 where no value was
	 * split, and less where estimated values took a split.
	 */
	exactShare: number;
	/**
	 * The share of the areas and periods reached at all, or dropped by a
	 * crosswalk that does not carry them, that hold a value. A source area no
	 * crosswalk carries counts against it, so a series that loses changed wards
	 * does not score as whole.
	 */
	coverage: number;
};

/** The quality of a series from the values and the gaps it ended with. */
export const qualityOf = (
	observations: readonly ConvertedObservation[],
	gaps: readonly SeriesGap[],
): Quality => {
	let total = 0;
	let estimated = 0;
	for (const o of observations) {
		// A measure can hold negative values, such as a net change, so the share
		// is of the magnitude, and rounding never takes it outside 0 to 1.
		total += Math.abs(o.value);
		estimated += Math.min(o.estimated ?? 0, Math.abs(o.value));
	}
	const reached = observations.length + gaps.length;
	return {
		exactShare:
			total > 0 ? Math.min(1, Math.max(0, 1 - estimated / total)) : 1,
		coverage: reached > 0 ? observations.length / reached : 0,
	};
};

export type SeriesGap = {
	/** The target area, or the source area where the reason is `not-carried`. */
	area: number;
	period: number;
	reason: SeriesGapReason;
	/**
	 * Where the reason is `not-carried`, the step of the route (0 is the first)
	 * that has no edge for the area.
	 */
	step?: number;
};

export type InputRole = "value" | "numerator" | "denominator" | "weight";

export type ConvertedSeries = {
	planId: string;
	key: string;
	datasetId: number;
	measureId: number;
	releaseId: number;
	rule: "sum" | "rebuild" | "carry";
	basis: ConversionBasis;
	/** The first is the series the converted one derives from. */
	inputs: { role: InputRole; series: SeriesRow }[];
	crosswalks: {
		position: number;
		id: number;
		slug: string;
		reversed: boolean;
	}[];
	note: string | null;
	periods: number;
	quality: Quality;
	observations: ConvertedObservation[];
	gaps: SeriesGap[];
	/**
	 * For a rebuilt ratio, the same rebuild made on the source areas and
	 * compared with the published ratio there.
	 */
	sourceCheck?: { compared: number; maxDifference: number };
};

/**
 * The error factor of a splitting method on a basis for a class of measure,
 * where one was measured.
 */
export type ErrorFactors = (
	method: string,
	basis: ConversionBasis,
	measureClass: string,
) => number | undefined;

/** The factors the backtest fitted, for every class of measure it fitted. */
export const readErrorFactors = (backtest: DatabaseSync): ErrorFactors => {
	const factors = new Map(
		(
			backtest
				.prepare(
					"SELECT method, basis_id AS basis, measure_class AS measureClass, factor FROM conversion_error",
				)
				.all() as {
				method: string;
				basis: string;
				measureClass: string;
				factor: number;
			}[]
		).map((row) => [
			`${row.method}|${row.basis}|${row.measureClass}`,
			row.factor,
		]),
	);
	return (method, basis, measureClass) =>
		factors.get(`${method}|${basis}|${measureClass}`);
};

/** Why a published series was not converted onto the plan entry's target. */
export type SkipReason =
	/**
	 * The target release already publishes every period the source holds.
	 * Ordinary series match by dataset, measure and members. Totals match by
	 * measure across datasets. Any remaining periods are converted.
	 */
	| "published-on-target"
	/** A rebuilt ratio or mean lacks a published numerator, denominator or weight to be rebuilt from. */
	| "missing-component"
	/** The route reached no value: every target was a gap. */
	| "no-values";

export type ConversionContext = {
	database: DatabaseSync;
	resolver: Resolver;
	observations?: ReturnType<typeof createConversionObservationReader>;
	/** The rule of each measure, by slug. */
	rules: ReadonlyMap<string, ConversionRule>;
	factors: ErrorFactors;
	/** Told of every published series the entry left out, and why. */
	skipped?: (entry: PlanEntry, source: SeriesRow, reason: SkipReason) => void;
};

export const convertedKey = (sourceKey: string, target: string) =>
	`${sourceKey}~converted:${target}`;

/**
 * The periods a release publishes for a dataset's measure, by the members of
 * each series.
 */
const periodsPublished = (
	database: DatabaseSync,
	entry: PlanEntry,
	release: number,
	periodsOf: (series: number) => readonly PeriodRow[],
) => {
	const published = new Map<string, Set<number>>();
	for (const series of publishedSeries(database, {
		dataset: entry.source.dataset,
		measure: entry.source.measure,
		release,
	})) {
		const held = published.get(series.members) ?? new Set<number>();
		for (const period of periodsOf(series.id)) held.add(period.id);
		published.set(series.members, held);
	}
	return published;
};

/**
 * The periods a release publishes for a measure in any dataset. A total is
 * official on the target if any series of the measure is published there for
 * the period, since a published breakdown adds up to the total.
 */
const periodsOfMeasure = (
	database: DatabaseSync,
	measure: string,
	release: number,
) =>
	new Set(
		(
			database
				.prepare(
					`SELECT DISTINCT o.period_id AS period
					FROM series s
					JOIN measure m ON m.id = s.measure_id
					JOIN observation o ON o.series_id = s.id
					WHERE m.slug = ? AND s.release_id = ? AND s.method = 'published'`,
				)
				.all(measure, release) as { period: number }[]
		).map((row) => row.period),
	);

/**
 * The key of the sum of series: the release they share and the members every
 * one of them holds, so the dimension summed over is dropped.
 */
export const totalKey = (parts: readonly SeriesRow[]) => {
	const [first] = parts;
	if (!first) throw new Error("A total needs a series to add");
	const shared = first.members
		.split("/")
		.filter(
			(member) =>
				member !== "" &&
				parts.every((part) => part.members.split("/").includes(member)),
		);
	return [first.key.split("/").slice(0, 3).join("/"), ...shared].join("/");
};

type ObservedValue = readonly [area: number, value: number];

/** Reuse published observations when several targets read the same series. */
class DenseObservationValues implements AreaValues {
	readonly size: number;
	private readonly first: number;
	private readonly values: Float64Array;

	constructor(size: number, first: number, values: Float64Array) {
		this.size = size;
		this.first = first;
		this.values = values;
	}

	get(area: number) {
		const value = this.values[area - this.first];
		return Number.isNaN(value) ? undefined : value;
	}

	has(area: number) {
		return this.get(area) !== undefined;
	}

	*keys() {
		for (let index = 0; index < this.values.length; index++)
			if (!Number.isNaN(this.values[index])) yield this.first + index;
	}

	*[Symbol.iterator](): IterableIterator<[number, number]> {
		for (let index = 0; index < this.values.length; index++) {
			const value = this.values[index]!;
			if (!Number.isNaN(value)) yield [this.first + index, value];
		}
	}
}

const compactObservations = (values: Map<number, number>) => {
	if (values.size >= 1024) {
		// Keep iteration order and bound the storage for gaps in area IDs.
		const first = values.keys().next().value!;
		let last = first - 1;
		for (const area of values.keys()) {
			if (area <= last || area - first >= 2 * values.size)
				return { values, cost: values.size };
			last = area;
		}
		const cells = new Float64Array(last - first + 1).fill(Number.NaN);
		for (const [area, value] of values) cells[area - first] = value;
		return {
			values: new DenseObservationValues(values.size, first, cells),
			cost: Math.ceil(cells.byteLength / 20),
		};
	}
	return { values, cost: values.size };
};

export const createConversionObservationReader = (database: DatabaseSync) => {
	// A flagged or empty observation is a missing input.
	const readValues = database.prepare(
		"SELECT area_version_id AS area, value FROM observation WHERE series_id = ? AND period_id = ? AND value IS NOT NULL AND status_id = ?",
	);
	readValues.setReturnArrays(true);
	const readBatch = database.prepare(
		"SELECT period_id, area_version_id, value FROM observation WHERE series_id = ? AND period_id BETWEEN ? AND ? AND value IS NOT NULL AND status_id = ?",
	);
	readBatch.setReturnArrays(true);
	const readPeriods = database.prepare(
		`SELECT p.id, p.label, p.start_date AS start, o.rows
		FROM (
			SELECT period_id, count(*) AS rows FROM observation
			WHERE series_id = ? GROUP BY period_id
		) o JOIN period p ON p.id = o.period_id
		ORDER BY p.start_date, p.id`,
	);
	const valuesByPeriod = new Map<
		string,
		{ values: AreaValues; cost: number }
	>();
	type CountedPeriod = PeriodRow & { rows: number };
	const periodsBySeries = new Map<
		number,
		{
			chronological: CountedPeriod[];
			byId: CountedPeriod[];
		}
	>();
	const publishedMeasurePeriods = new Map<string, ReadonlySet<number>>();
	// Keep the observation and total caches within the same value budget.
	// Count a Map entry as at least 20 bytes when comparing it with a
	// compact array. Keep the original cap for periods that need a Map.
	const maxValues = 400_000;
	const maxTotalValues = 100_000;
	const maxPeriods = 8192;
	const maxBatchRows = 65_536;
	const empty: AreaValues = new Map();
	let storedValues = 0;
	let totalKey = "";
	let storedTotalValues = 0;
	const totals = new Map<number, ReadonlyMap<number, number>>();
	const periodsOf = (series: number) => {
		let periods = periodsBySeries.get(series);
		if (!periods) {
			const chronological = readPeriods.all(series) as CountedPeriod[];
			periods = {
				chronological,
				byId: [...chronological].sort(
					(left, right) => left.id - right.id,
				),
			};
			periodsBySeries.set(series, periods);
		}
		return periods;
	};
	const remember = (key: string, values: Map<number, number>) => {
		const entry = compactObservations(values);
		if (entry.cost > maxValues) return values;
		while (
			storedValues + entry.cost > maxValues ||
			valuesByPeriod.size >= maxPeriods
		) {
			const [oldest, evicted] = valuesByPeriod.entries().next().value!;
			valuesByPeriod.delete(oldest);
			storedValues -= evicted.cost;
		}
		valuesByPeriod.set(key, entry);
		storedValues += entry.cost;
		return entry.values;
	};
	const reader = {
		values(series: number, period: number) {
			const key = `${series}|${period}`;
			const cached = valuesByPeriod.get(key);
			if (cached) {
				valuesByPeriod.delete(key);
				valuesByPeriod.set(key, cached);
				return cached.values;
			}
			const { byId } = periodsOf(series);
			const first = byId.findIndex((item) => item.id === period);
			if (first < 0) return empty;
			// The observation primary key is ordered by series, area, then
			// period. Read adjacent periods together to share that series scan.
			let end = first + 1;
			let count = byId[first]!.rows;
			for (; end < byId.length; end++) {
				const item = byId[end]!;
				if (
					count + item.rows > maxBatchRows ||
					valuesByPeriod.has(`${series}|${item.id}`)
				)
					break;
				count += item.rows;
			}
			if (end === first + 1) {
				const rows = readValues.all(
					series,
					period,
					STATUS_OBSERVED,
				) as unknown as readonly ObservedValue[];
				return remember(key, new Map(rows));
			}
			const batch = new Map<number, Map<number, number>>();
			for (let index = first; index < end; index++)
				batch.set(byId[index]!.id, new Map());
			const rows = readBatch.all(
				series,
				period,
				byId[end - 1]!.id,
				STATUS_OBSERVED,
			) as unknown as readonly [number, number, number][];
			for (const [id, area, value] of rows)
				batch.get(id)?.set(area, value);
			for (const [id, values] of batch)
				if (id !== period) remember(`${series}|${id}`, values);
			return remember(key, batch.get(period)!);
		},
		periods: (series: number): readonly PeriodRow[] =>
			periodsOf(series).chronological,
		publishedAreas(dataset: string, measure: string, release: number) {
			const areas = new Map<number, number>();
			for (const series of publishedSeries(database, {
				dataset,
				measure,
				release,
			}))
				for (const { id, rows } of periodsOf(series.id).chronological)
					if (rows > (areas.get(id) ?? 0)) areas.set(id, rows);
			return areas;
		},
		measurePeriods(measure: string, release: number) {
			const key = `${measure}|${release}`;
			let periods = publishedMeasurePeriods.get(key);
			if (!periods) {
				periods = periodsOfMeasure(database, measure, release);
				publishedMeasurePeriods.set(key, periods);
			}
			return periods;
		},
		summed(parts: readonly SeriesRow[]) {
			if (parts.length === 1) {
				const id = parts[0]!.id;
				return (period: number) => reader.values(id, period);
			}
			const key = parts.map(({ id }) => id).join(",");
			return (period: number) => {
				if (key !== totalKey) {
					totalKey = key;
					totals.clear();
					storedTotalValues = 0;
				}
				const cached = totals.get(period);
				if (cached !== undefined) return cached;
				const sum = summedValues(reader.values, parts, period);
				if (
					storedTotalValues + sum.size <= maxTotalValues &&
					totals.size < maxPeriods
				) {
					totals.set(period, sum);
					storedTotalValues += sum.size;
				}
				return sum;
			};
		},
	};
	return reader;
};

/**
 * Add values by area where every part has an observed value. An area any part
 * lacks is left out, so conversion reports the targets it feeds as missing.
 */
const summedValues = (
	readObserved: (series: number, period: number) => AreaValues,
	parts: readonly SeriesRow[],
	period: number,
) => {
	const [first, ...rest] = parts;
	const sums = new Map(first ? readObserved(first.id, period) : []);
	for (const part of rest) {
		if (sums.size === 0) break;
		const values = readObserved(part.id, period);
		for (const [area, sum] of sums) {
			const value = values.get(area);
			if (value === undefined) sums.delete(area);
			else sums.set(area, sum + value);
		}
	}
	return sums;
};

const idsOfSeries = (database: DatabaseSync, series: number) =>
	database
		.prepare(
			"SELECT dataset_id AS datasetId, measure_id AS measureId FROM series WHERE id = ? AND method = 'published'",
		)
		.get(series) as { datasetId: number; measureId: number };

const crosswalksOf = (steps: readonly Step[]) =>
	steps
		.flatMap((step) =>
			step.crosswalks.map((crosswalk) => ({
				id: crosswalk.id,
				slug: crosswalk.slug,
				reversed: step.reversed,
			})),
		)
		.map((crosswalk, position) => ({ position, ...crosswalk }));

const collectGaps = (
	converted: Pick<ConvertedValues, "gaps" | "uncarried">,
	period: number,
	gaps: SeriesGap[],
	seen = new Set<number>(),
) => {
	for (const [area, reason] of converted.gaps)
		if (!seen.has(area)) {
			seen.add(area);
			gaps.push({ area, period, reason });
		}
	converted.uncarried.forEach((areas, step) => {
		for (const area of areas)
			if (!seen.has(area)) {
				seen.add(area);
				gaps.push({ area, period, reason: "not-carried", step });
			}
	});
	return seen;
};

/**
 * The converted series of a plan entry. Where the context listens for skips,
 * a source that reached no value is skipped, not stored empty.
 */
export function* convertEntry(
	context: ConversionContext,
	entry: PlanEntry,
): Generator<ConvertedSeries> {
	for (const converted of convertSources(context, entry)) {
		if (context.skipped && converted.observations.length === 0)
			context.skipped(entry, converted.inputs[0]!.series, "no-values");
		else yield converted;
	}
}

function* convertSources(
	context: ConversionContext,
	entry: PlanEntry,
): Generator<ConvertedSeries> {
	const { database, resolver } = context;
	const observationReader =
		context.observations ?? createConversionObservationReader(database);
	const observedValues = observationReader.values;
	const basis = entry.basis ?? "population";
	const from = resolver.releaseId(entry.source.release);
	const to = resolver.releaseId(entry.target);
	const routeSteps = stepsOf(resolver, entry.route, basis, from);
	const steps = routeSteps.map((step, index) => {
		const outside = resolver.outside(step.fromRelease, to);
		return {
			...step,
			...(outside.size > 0 ? { outside } : {}),
			...(entry.partialTarget && index === routeSteps.length - 1
				? { partial: true as const }
				: {}),
		};
	});
	if (steps.at(-1)?.toRelease !== to)
		throw new Error(
			`${entry.id}: the route does not end on ${entry.target}`,
		);
	const rule = context.rules.get(entry.source.measure);
	if (!rule)
		throw new Error(`${entry.id}: no measure ${entry.source.measure}`);
	if (rule.rule === "refuse")
		throw new Error(
			`${entry.id}: ${entry.source.measure} is refused. ${rule.reason}`,
		);
	const seriesOf = (measure: string) =>
		publishedSeries(database, {
			dataset: entry.source.dataset,
			measure,
			release: from,
		});
	if (entry.total && rule.rule !== "sum")
		throw new Error(`${entry.id}: only a summed measure can be added up`);
	// A total is official on the target where any dataset publishes the
	// measure there for the period. A series is native only where the same
	// dataset publishes the same members.
	const officialTotal = entry.total
		? observationReader.measurePeriods(entry.source.measure, to)
		: undefined;
	const onTarget = entry.total
		? undefined
		: periodsPublished(database, entry, to, observationReader.periods);
	const skip = (source: SeriesRow, reason: SkipReason) =>
		context.skipped?.(entry, source, reason);
	// A period the target publishes stays native there. Only the others are
	// converted, so a series is skipped only when the target holds them all.
	const periodsToConvert = new Map<SeriesRow, PeriodRow[]>();
	const sources = seriesOf(entry.source.measure).filter((series) => {
		if (entry.members && !entry.members.test(series.members)) return false;
		const native = officialTotal ?? onTarget!.get(series.members);
		const periods = observationReader
			.periods(series.id)
			.filter((period) => !native?.has(period.id));
		if (periods.length > 0) {
			periodsToConvert.set(series, periods);
			return true;
		}
		skip(series, "published-on-target");
		return false;
	});
	if (sources.length === 0 && !context.skipped)
		throw new Error(`${entry.id}: no published series to convert`);
	const methodOf = (crosswalk: number) =>
		resolver.router.crosswalk(crosswalk).method;
	/** The factor of a split value, where its splits are of one measured method. */
	const factorOf = (carried: CarriedValue, measureClass: string) => {
		const methods = new Set([...carried.splits].map(methodOf));
		if (methods.size !== 1) return undefined;
		return context.factors([...methods][0]!, basis, measureClass);
	};
	const weights =
		rule.rule === "rebuild" && "weight" in rule
			? seriesOf(rule.weight)
			: undefined;
	const parts =
		rule.rule === "rebuild" && !("weight" in rule)
			? {
					numerator: seriesOf(rule.numerator),
					denominator: seriesOf(rule.denominator),
				}
			: undefined;

	/**
	 * Values summed over the areas carried through the route: kept where they
	 * regrouped whole areas, estimated with bounds where they took a measured
	 * split, and a gap otherwise.
	 */
	const convertSums = (
		periods: readonly PeriodRow[],
		valuesOf: (period: number) => AreaValues,
		members: string,
		observations: ConvertedObservation[],
		gaps: SeriesGap[],
	) => {
		if (rule.rule !== "sum") throw new Error("Not a summed measure");
		const measureClass =
			entry.estimates === true && rule.splitBasis === basis
				? populationClassOf(members)
				: undefined;
		for (const period of periods) {
			const converted = convertObservationSums(
				steps,
				valuesOf(period.id),
			);
			const seen = collectGaps(converted, period.id, gaps);
			for (const [area, carried] of converted.values) {
				if (typeof carried === "number" || isRegrouped(carried)) {
					observations.push({
						area,
						period: period.id,
						value:
							typeof carried === "number"
								? carried
								: carried.value,
						status: STATUS_DERIVED,
						lower: null,
						upper: null,
					});
					continue;
				}
				const factor =
					measureClass === undefined
						? undefined
						: factorOf(carried, measureClass);
				if (factor === undefined) {
					if (!seen.has(area))
						gaps.push({
							area,
							period: period.id,
							reason: "unmeasured-split",
						});
					continue;
				}
				observations.push({
					area,
					period: period.id,
					value: carried.value,
					status: STATUS_ESTIMATED,
					estimated: carried.estimated,
					...boundsOf(carried, factor),
				});
			}
		}
	};
	const baseOf = (
		source: SeriesRow,
		key: string,
		periods: number,
		observations: ConvertedObservation[],
		gaps: SeriesGap[],
	) => ({
		planId: entry.id,
		key: convertedKey(key, entry.target),
		...idsOfSeries(database, source.id),
		releaseId: to,
		basis,
		crosswalks: crosswalksOf(steps),
		note: entry.note ?? null,
		periods,
		observations,
		gaps,
	});

	if (entry.total) {
		if (sources.length === 0) return;
		const byId = new Map<number, PeriodRow>();
		for (const source of sources)
			for (const period of periodsToConvert.get(source)!)
				byId.set(period.id, period);
		const periods = [...byId.values()].sort(
			(a, b) => a.start.localeCompare(b.start) || a.id - b.id,
		);
		const key = totalKey(sources);
		const observations: ConvertedObservation[] = [];
		const gaps: SeriesGap[] = [];
		convertSums(
			periods,
			observationReader.summed(sources),
			membersOfKey(key),
			observations,
			gaps,
		);
		yield {
			...baseOf(sources[0]!, key, periods.length, observations, gaps),
			quality: qualityOf(observations, gaps),
			rule: "sum",
			inputs: sources.map((series) => ({ role: "value", series })),
		};
		return;
	}

	// A member of a contest with no row for an area that held the contest,
	// such as a party that did not stand in one ward, polled nothing there. It
	// is carried as 0, so the wards it did stand in still add up.
	const padded =
		rule.rule === "sum" && ABSENT_AS_ZERO.has(entry.source.measure);
	const contestants = padded ? seriesOf(entry.source.measure) : [];
	const contested = new Map<number, ReadonlySet<number>>();
	const contestAreas = (period: number) => {
		let areas = contested.get(period);
		if (!areas) {
			const held = new Set<number>();
			for (const series of contestants)
				for (const area of observedValues(series.id, period).keys())
					held.add(area);
			contested.set(period, (areas = held));
		}
		return areas;
	};
	const sumValuesOf = (source: SeriesRow, period: number) => {
		const values = observedValues(source.id, period);
		if (!padded) return values;
		const paddedValues = new Map(values);
		for (const area of contestAreas(period))
			if (!values.has(area)) paddedValues.set(area, 0);
		return paddedValues;
	};
	// A target is converted for every member of a contest or for none. One
	// member can pass a split ward that it polled nothing in while the others
	// cannot, which would leave a contest with that member alone. The contest's
	// total votes take the same route, so its gaps are every member's gaps.
	const contestGaps = new Map<number, ReadonlyMap<number, SeriesGapReason>>();
	const contestGapsOf = (period: PeriodRow, members: string) => {
		let held = contestGaps.get(period.id);
		if (!held) {
			const totals = new Map<number, number>();
			for (const series of contestants)
				for (const [area, value] of observationReader.values(
					series.id,
					period.id,
				))
					totals.set(area, (totals.get(area) ?? 0) + value);
			for (const area of contestAreas(period.id))
				if (!totals.has(area)) totals.set(area, 0);
			const gaps: SeriesGap[] = [];
			convertSums([period], () => totals, members, [], gaps);
			contestGaps.set(
				period.id,
				(held = new Map(
					gaps
						.filter((gap) => gap.reason !== "not-carried")
						.map((gap) => [gap.area, gap.reason]),
				)),
			);
		}
		return held;
	};

	for (const source of sources) {
		const observations: ConvertedObservation[] = [];
		const gaps: SeriesGap[] = [];
		const periods = periodsToConvert.get(source)!;
		const base = baseOf(
			source,
			source.key,
			periods.length,
			observations,
			gaps,
		);
		if (rule.rule === "sum") {
			convertSums(
				periods,
				(period) => sumValuesOf(source, period),
				source.members,
				observations,
				gaps,
			);
			// A member that polled nothing across a whole target stays absent,
			// as it is on the source release, rather than a stored 0.
			if (padded) {
				const byId = new Map(
					periods.map((period) => [period.id, period]),
				);
				let kept = 0;
				for (const row of observations) {
					const reason = contestGapsOf(
						byId.get(row.period)!,
						source.members,
					).get(row.area);
					if (reason)
						gaps.push({
							area: row.area,
							period: row.period,
							reason,
						});
					else if (row.value !== 0) observations[kept++] = row;
				}
				observations.length = kept;
			}
			yield {
				...base,
				quality: qualityOf(observations, gaps),
				rule: "sum",
				inputs: [{ role: "value", series: source }],
			};
			continue;
		}

		if (rule.rule === "carry") {
			for (const period of periods) {
				const values = observedValues(source.id, period.id);
				const converted = convertObservations(steps, values);
				// The share of a source area that reaches the target: 1 only
				// where every edge on the way takes the whole of it.
				const ones = new Map<number, number>();
				for (const area of values.keys()) ones.set(area, 1);
				const reached = convertObservations(steps, ones);
				const seen = collectGaps(converted, period.id, gaps);
				const estimates = rule.proxyWeight
					? convertProxyWeightedMeans(
							steps,
							values,
							resolver.populations(from),
						)
					: undefined;
				for (const [area, carried] of converted.values) {
					const whole = reached.values.get(area);
					const estimate = estimates?.get(area);
					if (
						carried.inputs === 1 &&
						isRegrouped(carried) &&
						whole !== undefined &&
						Math.abs(whole.value - 1) < WHOLE_TOLERANCE
					)
						observations.push({
							area,
							period: period.id,
							value: carried.value,
							status: STATUS_DERIVED,
							lower: null,
							upper: null,
						});
					else if (estimate && !seen.has(area))
						observations.push({
							area,
							period: period.id,
							value: estimate.value,
							status: STATUS_ESTIMATED,
							estimated: Math.abs(estimate.value),
							lower: estimate.lower,
							upper: estimate.upper,
						});
					else if (!seen.has(area))
						gaps.push({
							area,
							period: period.id,
							reason: "not-combinable",
						});
				}
			}
			yield {
				...base,
				quality: qualityOf(observations, gaps),
				rule: "carry",
				inputs: [{ role: "value", series: source }],
			};
			continue;
		}

		if ("weight" in rule) {
			// The weight broken down as the mean is, or else the one weight held
			// with no breakdown, which then weights every breakdown of the mean.
			const weight =
				weights!.find((series) => series.members === source.members) ??
				(weights!.length === 1 && weights![0]!.members === ""
					? weights![0]
					: undefined);
			if (!weight) {
				if (!context.skipped)
					throw new Error(
						`${entry.id}: ${source.key} has no published ${rule.weight} to be weighted by`,
					);
				skip(source, "missing-component");
				continue;
			}
			for (const period of periods) {
				const rebuilt = convertWeightedMeans(
					steps,
					observedValues(source.id, period.id),
					observedValues(weight.id, period.id),
				);
				for (const [area, value] of rebuilt.values)
					observations.push({
						area,
						period: period.id,
						value,
						status: STATUS_DERIVED,
						lower: null,
						upper: null,
					});
				for (const [area, reason] of rebuilt.gaps)
					gaps.push({ area, period: period.id, reason });
				rebuilt.uncarried.forEach((areas, step) => {
					for (const area of areas)
						gaps.push({
							area,
							period: period.id,
							reason: "not-carried",
							step,
						});
				});
			}
			yield {
				...base,
				quality: qualityOf(observations, gaps),
				rule: "rebuild",
				inputs: [
					{ role: "value", series: source },
					{ role: "weight", series: weight },
				],
			};
			continue;
		}

		const numerator = parts!.numerator.find(
			(series) => series.members === source.members,
		);
		const denominator = parts!.denominator.find(
			(series) => series.members === source.members,
		);
		if (!numerator || !denominator) {
			if (!context.skipped)
				throw new Error(
					`${entry.id}: ${source.key} has no published ${numerator ? rule.denominator : rule.numerator} to be rebuilt from`,
				);
			skip(source, "missing-component");
			continue;
		}
		const check = { compared: 0, maxDifference: 0 };
		for (const period of periods) {
			const top = observedValues(numerator.id, period.id);
			const bottom = observedValues(denominator.id, period.id);
			// The same rebuild on the source areas, against what was published there.
			for (const [area, published] of observedValues(
				source.id,
				period.id,
			)) {
				const n = top.get(area);
				const d = bottom.get(area);
				if (n === undefined || d === undefined || d <= 0) continue;
				check.compared += 1;
				check.maxDifference = Math.max(
					check.maxDifference,
					Math.abs((rule.scale * n) / d - published),
				);
			}
			const tops = convertObservations(steps, top);
			const bottoms = convertObservations(steps, bottom);
			const seen = collectGaps(tops, period.id, gaps);
			collectGaps(bottoms, period.id, gaps, seen);
			const gap = (area: number, reason: SeriesGapReason) => {
				if (seen.has(area)) return;
				seen.add(area);
				gaps.push({ area, period: period.id, reason });
			};
			for (const [area, n] of tops.values) {
				const d = bottoms.values.get(area);
				if (!d) gap(area, "missing-input");
				else if (!isRegrouped(n) || !isRegrouped(d))
					gap(area, "unmeasured-split");
				else if (d.value <= 0) gap(area, "no-denominator");
				else
					observations.push({
						area,
						period: period.id,
						value: (rule.scale * n.value) / d.value,
						status: STATUS_DERIVED,
						lower: null,
						upper: null,
					});
			}
			for (const area of bottoms.values.keys())
				if (!tops.values.has(area)) gap(area, "missing-input");
		}
		yield {
			...base,
			quality: qualityOf(observations, gaps),
			rule: "rebuild",
			inputs: [
				{ role: "numerator", series: numerator },
				{ role: "denominator", series: denominator },
			],
			sourceCheck: check,
		};
	}
}
