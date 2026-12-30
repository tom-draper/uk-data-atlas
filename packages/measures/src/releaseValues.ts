import type { SqlReader } from "@uk-data-atlas/atlas-db";
import { WeightedCache } from "@uk-data-atlas/geography";
import {
	cachedPublishedOf,
	convertedReleases,
	periodMetadataOf,
	periodsOf,
	readReleaseSeries,
	seriesRows,
	type ConversionRuleName,
	type ReleaseGap,
	type ReleaseSeries,
	type ReleaseSeriesPart,
	type ReleaseSeriesSpec,
	type ReleaseValue,
	type SeriesRow,
} from "./releaseSeries.ts";

/**
 * A measure across every area of one boundary release, and the releases it
 * can be read on at all: what the website's boundary scale shows, from the
 * same converted series `readReleaseSeries` reads for one area.
 */

/** How a measure stands on one release that holds converted series. */
export type ReleaseConversion = {
	geography: string;
	release: string;
	/**
	 * `native` where only the release's own published values are held,
	 * `exact` where every converted series regrouped whole source areas,
	 * `estimated` where some split a source area by a weight, and
	 * `unavailable` where nothing is held on the release.
	 */
	state: "native" | "exact" | "estimated" | "unavailable";
	/** Periods published on the release itself. */
	nativePeriods: string[];
	/** Periods converted onto the release that it does not publish itself. */
	convertedPeriods: string[];
	conversion?: {
		rules: ConversionRuleName[];
		bases: string[];
		/** The releases the converted values were published on. */
		sourceReleases: string[];
		/** The least share of any converted series regrouped from whole source areas. */
		exactShare: number;
		/** The least share of reached areas any converted series holds a value for. */
		coverage: number;
	};
	/** Why source releases were not converted onto this one. */
	reasons: Array<{ release: string; reason: string; note?: string }>;
};

type ConversionRow = {
	rule: ConversionRuleName;
	basis: string;
	exact: boolean;
	exactShare: number;
	coverage: number;
	sourceRelease: string;
};

type Held = {
	/** Period id to whether the release publishes it itself. */
	periods: Map<number, "native" | "converted">;
	converted: Set<number>;
	/** Series the release publishes itself. */
	native: Set<number>;
	reasons: ReleaseConversion["reasons"];
};

const publishedFor = (
	database: SqlReader,
	cacheKey: object | undefined,
	parts: readonly ReleaseSeriesPart[],
) => {
	const seen = new Set<number>();
	const published: SeriesRow[] = [];
	for (const part of parts)
		for (const row of cachedPublishedOf(database, cacheKey, part))
			if (!seen.has(row.id)) {
				seen.add(row.id);
				published.push(row);
			}
	return published;
};

/** The periods a quantity holds on the target, and the series that hold them. */
const heldOn = (
	database: SqlReader,
	cacheKey: object | undefined,
	parts: readonly ReleaseSeriesPart[],
	target: { id: number; key: string },
): Held => {
	const periodsKey = cacheKey ?? database;
	const held: Held = {
		periods: new Map(),
		converted: new Set(),
		native: new Set(),
		reasons: [],
	};
	const convertedSeries = database.prepare(
		"SELECT id FROM series WHERE key = ? AND method = 'converted' AND release_id = ?",
	);
	const totalsOf = database.prepare(
		`SELECT s.id, group_concat(si.input_series_id) AS inputs FROM series s
		JOIN series_input si ON si.series_id = s.id AND si.role = 'value'
		WHERE s.method = 'converted' AND s.release_id = ?
			AND s.id IN (SELECT series_id FROM series_input WHERE input_series_id = ? AND role = 'value')
		GROUP BY s.id HAVING count(*) > 1`,
	);
	const skips = database.prepare(
		`SELECT k.reason, mc.reason AS note FROM conversion_skip k
		JOIN series s ON s.dataset_id = k.dataset_id AND s.measure_id = k.measure_id
			AND s.release_id = k.source_release_id AND s.method = 'published'
		LEFT JOIN measure_conversion mc ON mc.measure_id = k.measure_id AND k.reason = 'refused-measure'
		WHERE s.id = ? AND k.target_release_id = ? ORDER BY k.reason`,
	);
	const convertedPeriod = (period: number) => {
		if (!held.periods.has(period)) held.periods.set(period, "converted");
	};
	const byRelease = new Map<number, SeriesRow[]>();
	for (const series of publishedFor(database, cacheKey, parts)) {
		if (series.releaseId === target.id) {
			held.native.add(series.id);
			for (const period of periodsOf(database, periodsKey, series.id))
				held.periods.set(period, "native");
			continue;
		}
		byRelease.set(series.releaseId, [
			...(byRelease.get(series.releaseId) ?? []),
			series,
		]);
	}
	const reasons = new Map<string, ReleaseConversion["reasons"][number]>();
	for (const group of byRelease.values()) {
		let missing = false;
		for (const series of group) {
			const made = convertedSeries.get(
				`${series.key}~converted:${target.key}`,
				target.id,
			);
			if (!made) {
				missing = true;
				continue;
			}
			const id = Number(made.id);
			held.converted.add(id);
			for (const period of periodsOf(database, periodsKey, id))
				convertedPeriod(period);
		}
		if (!missing) continue;
		// A release whose parts were converted only as their total.
		const ids = new Set(group.map((series) => series.id));
		const total = totalsOf
			.all(target.id, group[0]!.id)
			.map((row) => ({
				id: Number(row.id),
				inputs: String(row.inputs).split(",").map(Number),
			}))
			.find(
				(row) =>
					row.inputs.length === ids.size &&
					row.inputs.every((input) => ids.has(input)),
			);
		if (total) {
			held.converted.add(total.id);
			for (const period of periodsOf(database, periodsKey, total.id))
				convertedPeriod(period);
			continue;
		}
		const release = group[0]!.release;
		const rows = skips.all(group[0]!.id, target.id);
		for (const row of rows.length > 0
			? rows
			: [{ reason: "no-route", note: null }]) {
			const reason = String(row.reason);
			reasons.set(`${release}|${reason}`, {
				release,
				reason,
				...(row.note === null ? {} : { note: String(row.note) }),
			});
		}
	}
	held.reasons = [...reasons.values()];
	return held;
};

const conversionRow = (
	database: SqlReader,
	series: number,
): ConversionRow | undefined => {
	const row = database
		.prepare(
			`SELECT c.rule, c.basis_id AS basis, c.exact, c.exact_share AS exactShare, c.coverage,
				r.geography || ':' || r.release AS sourceRelease
			FROM series_conversion c
			JOIN series_input si ON si.series_id = c.series_id AND si.role IN ('value', 'numerator')
			JOIN series i ON i.id = si.input_series_id AND i.method = 'published'
			JOIN area_release r ON r.id = i.release_id
			WHERE c.series_id = ?`,
		)
		.get(series);
	if (!row) return undefined;
	return {
		rule: row.rule === "rebuild" || row.rule === "carry" ? row.rule : "sum",
		basis: String(row.basis),
		exact: Number(row.exact) === 1,
		exactShare: Number(row.exactShare),
		coverage: Number(row.coverage),
		sourceRelease: String(row.sourceRelease),
	};
};

/**
 * The measure's state on every release that holds converted series, in
 * geography and release order. `periodLabel` names a stored period as the
 * caller serves it.
 */
export const readReleaseConversions = (
	database: SqlReader,
	spec: ReleaseSeriesSpec,
	periodLabel: (stored: string) => string = (stored) => stored,
	cacheKey?: object,
): ReleaseConversion[] => {
	const metadata = periodMetadataOf(database, cacheKey);
	const releaseId = database.prepare(
		"SELECT id FROM area_release WHERE geography = ? AND release = ?",
	);
	const labels = (periods: number[]) => [
		...new Set(
			periods
				.sort(
					(a, b) =>
						(metadata.get(a)?.start ?? "").localeCompare(
							metadata.get(b)?.start ?? "",
						) || a - b,
				)
				.map((period) =>
					periodLabel(metadata.get(period)?.label ?? String(period)),
				),
		),
	];
	return convertedReleases(database).map(({ geography, release }) => {
		const target = {
			id: Number(releaseId.get(geography, release)!.id),
			key: `${geography}:${release}`,
		};
		const value = heldOn(database, cacheKey, spec.parts, target);
		const under = spec.ratio
			? heldOn(database, cacheKey, spec.ratio.parts, target)
			: undefined;
		const native: number[] = [];
		const converted: number[] = [];
		for (const [period, kind] of value.periods) {
			const other = under ? under.periods.get(period) : kind;
			if (!other) continue;
			(kind === "native" && other === "native" ? native : converted).push(
				period,
			);
		}
		const used = [...value.converted, ...(under?.converted ?? [])].flatMap(
			(id) => conversionRow(database, id) ?? [],
		);
		const reasons = [...value.reasons, ...(under?.reasons ?? [])];
		const state: ReleaseConversion["state"] =
			converted.length > 0 && used.length > 0
				? used.every((row) => row.exact)
					? "exact"
					: "estimated"
				: native.length > 0
					? "native"
					: "unavailable";
		return {
			geography,
			release,
			state,
			nativePeriods: labels(native),
			convertedPeriods: labels(converted),
			...(converted.length > 0 && used.length > 0
				? {
						conversion: {
							rules: [...new Set(used.map((row) => row.rule))],
							bases: [...new Set(used.map((row) => row.basis))],
							sourceReleases: [
								...new Set(
									used.map((row) => row.sourceRelease),
								),
							].sort(),
							exactShare: Math.min(
								...used.map((row) => row.exactShare),
							),
							coverage: Math.min(
								...used.map((row) => row.coverage),
							),
						},
					}
				: {}),
			reasons,
		};
	});
};

/**
 * How many values a spec holds on one release, published or converted: one
 * per area and period, or per area where the period is named. A ratio counts
 * its numerator.
 */
export const countReleaseValues = (
	database: SqlReader,
	spec: ReleaseSeriesSpec,
	target: { geography: string; release: string },
	period?: string,
	periodLabel: (stored: string) => string = (stored) => stored,
	cacheKey?: object,
): number => {
	const release = database
		.prepare(
			"SELECT id FROM area_release WHERE geography = ? AND release = ?",
		)
		.get(target.geography, target.release);
	if (!release) return 0;
	const id = Number(release.id);
	const held = heldOn(database, cacheKey, spec.parts, {
		id,
		key: `${target.geography}:${target.release}`,
	});
	const metadata = periodMetadataOf(database, cacheKey);
	const holders = new Map<number, number[]>();
	for (const series of [...held.native, ...held.converted])
		for (const one of periodsOf(database, cacheKey ?? database, series))
			if (
				period === undefined ||
				periodLabel(metadata.get(one)?.label ?? String(one)) === period
			)
				holders.set(one, [...(holders.get(one) ?? []), series]);
	const alone = new Map<number, number[]>();
	let total = 0;
	for (const [one, series] of holders) {
		if (series.length === 1) {
			alone.set(series[0]!, [...(alone.get(series[0]!) ?? []), one]);
			continue;
		}
		// Series can overlap, such as the parts of a total, so each area
		// counts once a period.
		const row = database
			.prepare(
				`SELECT count(*) AS held FROM area_version v WHERE v.release_id = ? AND EXISTS (
					SELECT 1 FROM observation o WHERE o.series_id IN (${series.map(() => "?").join(", ")}) AND o.area_version_id = v.id AND o.period_id = ?)`,
			)
			.get(id, ...series, one);
		total += Number(row?.held ?? 0);
	}
	// A period only one series holds needs no such check, and counting its
	// rows in one pass is much faster on wards and smaller areas.
	for (const [series, periods] of alone) {
		const row = database
			.prepare(
				`SELECT count(*) AS held FROM observation WHERE series_id = ? AND period_id IN (${periods.map(() => "?").join(", ")})`,
			)
			.get(series, ...periods);
		total += Number(row?.held ?? 0);
	}
	return total;
};

/**
 * Every area's series on one release, read once per generation. Neighbourhood
 * releases have a hundred times the areas of council ones, so what is kept is
 * limited by the values and gaps it holds rather than by releases.
 */
const MAX_AREA_SERIES_ENTRIES = 200_000;
const areaSeriesCache = new WeakMap<
	object,
	WeightedCache<string, ReleaseSeries[]>
>();

const readAreaSeries = (
	database: SqlReader,
	spec: ReleaseSeriesSpec,
	target: { geography: string; release: string },
	periodLabel: (stored: string) => string,
	cacheKey: object | undefined,
): ReleaseSeries[] | undefined => {
	const key = JSON.stringify([spec, target]);
	const cache = cacheKey && areaSeriesCache.get(cacheKey);
	const held = cache?.get(key);
	if (held) return held;
	const release = database
		.prepare(
			"SELECT id FROM area_release WHERE geography = ? AND release = ?",
		)
		.get(target.geography, target.release);
	if (!release) return undefined;
	const rows = seriesRows(database, true);
	const series = database
		.prepare(
			"SELECT a.code FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.release_id = ? ORDER BY a.code",
		)
		.all(Number(release.id))
		.flatMap((row) => {
			const one = readReleaseSeries(
				database,
				spec,
				target,
				String(row.code),
				periodLabel,
				cacheKey,
				rows,
			);
			return one ? [one] : [];
		});
	if (cacheKey) {
		let map = areaSeriesCache.get(cacheKey);
		if (!map)
			areaSeriesCache.set(
				cacheKey,
				(map = new WeightedCache(MAX_AREA_SERIES_ENTRIES)),
			);
		map.set(
			key,
			series,
			series.reduce(
				(total, one) => total + 1 + one.values.length + one.gaps.length,
				0,
			),
		);
	}
	return series;
};

export type ReleaseAreaValue = Omit<ReleaseValue, "periodId" | "period"> & {
	areaCode: string;
	areaName: string;
};

export type ReleaseAreaGap = Pick<ReleaseGap, "sources"> & {
	areaCode: string;
	areaName: string;
};

export type ReleaseValues = {
	target: { geography: string; release: string };
	/** Every period any area holds a value or gap in, oldest first. */
	periods: Array<{
		period: string;
		native: number;
		exact: number;
		weighted: number;
		gaps: number;
	}>;
	/** The period served: the one asked for, else the latest with a value. */
	period: string | null;
	values: ReleaseAreaValue[];
	gaps: ReleaseAreaGap[];
	conversion?: ReleaseSeries["conversion"];
};

/**
 * Every area's value on one release in one period, or undefined where the
 * release does not exist. Without a period, the latest period with a value
 * is served. A period no area holds serves no values, with `period` null.
 */
export const readReleaseValues = (
	database: SqlReader,
	spec: ReleaseSeriesSpec,
	target: { geography: string; release: string },
	period?: string,
	periodLabel: (stored: string) => string = (stored) => stored,
	cacheKey?: object,
): ReleaseValues | undefined => {
	const all = readAreaSeries(database, spec, target, periodLabel, cacheKey);
	if (!all) return undefined;
	const metadata = periodMetadataOf(database, cacheKey);
	const counts = new Map<
		number,
		ReleaseValues["periods"][number] & { start: string }
	>();
	const countOf = (periodId: number, label: string) => {
		let held = counts.get(periodId);
		if (!held)
			counts.set(
				periodId,
				(held = {
					period: label,
					native: 0,
					exact: 0,
					weighted: 0,
					gaps: 0,
					start: metadata.get(periodId)?.start ?? "",
				}),
			);
		return held;
	};
	for (const series of all) {
		for (const value of series.values)
			countOf(value.periodId, value.period)[value.method] += 1;
		for (const gap of series.gaps)
			countOf(gap.periodId, gap.period).gaps += 1;
	}
	const ordered = [...counts.entries()]
		.sort(([a, x], [b, y]) => x.start.localeCompare(y.start) || a - b)
		.map(([, row]) => row);
	const served =
		period === undefined
			? [...ordered]
					.reverse()
					.find((row) => row.native + row.exact + row.weighted > 0)
			: ordered.find((row) => row.period === period);
	const values: ReleaseAreaValue[] = [];
	const gaps: ReleaseAreaGap[] = [];
	if (served)
		for (const series of all) {
			const area = {
				areaCode: series.areaCode,
				areaName: series.areaName,
			};
			const value = series.values.find(
				(one) => one.period === served.period,
			);
			if (value) {
				const { periodId: _, period: __, ...rest } = value;
				values.push({ ...area, ...rest });
				continue;
			}
			const gap = series.gaps.find((one) => one.period === served.period);
			if (gap) gaps.push({ ...area, sources: gap.sources });
		}
	const conversion = all.find((series) => series.conversion)?.conversion;
	return {
		target,
		periods: ordered.map(({ start: _, ...row }) => row),
		period: served?.period ?? null,
		values,
		gaps,
		...(conversion ? { conversion } : {}),
	};
};
