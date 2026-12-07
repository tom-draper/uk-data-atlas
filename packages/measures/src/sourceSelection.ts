import type { Measure, MeasureSource } from "./dataCatalog.ts";
import { MEASURE_PREFERENCES } from "./measurePreferences.ts";

export type SourceQuery = {
	period?: string | null;
	geography?: string | null;
	boundaryYear?: string | null;
	datasetId?: string | null;
};

export type DefaultedSource = {
	source: MeasureSource;
	period: string;
	geography: string;
	boundaryYear: string;
	/** Parameters the caller omitted and the route selected deliberately. */
	defaulted: Record<string, string | number>;
};

/** What a source choice needs of a measure: its sources and the id its preference is under. */
export type SourceChoiceMeasure = Pick<Measure, "sources"> &
	Partial<Pick<Measure, "id" | "series">>;

/** Whether a source holds the area a request is about. */
export type HoldsArea = (source: MeasureSource) => boolean;

const covers = (source: MeasureSource, countries: Set<string>) =>
	[...countries].every((country) =>
		source.coverage.countries.includes(country as never),
	);

/**
 * Of sources on one partition, the one the measure's reviewed dataset order
 * (`MEASURE_PREFERENCES`) prefers. For one area, the most preferred source
 * that holds it. For a whole partition, or an area none holds, the most
 * preferred of those covering every country any of them covers, so one
 * nation's estimates never stand in for the whole UK's. Undefined where the
 * measure declares no order, or the order does not rank any of them.
 */
export const preferredSource = (
	measure: SourceChoiceMeasure,
	sources: MeasureSource[],
	holds?: HoldsArea,
): MeasureSource | undefined => {
	if (new Set(sources.map((source) => source.datasetId)).size <= 1)
		return sources[0];
	const slug = measure.series?.measure ?? measure.id;
	const order = slug ? MEASURE_PREFERENCES[slug]?.datasets?.order : undefined;
	if (!order) return undefined;
	const holding = holds ? sources.filter(holds) : [];
	const countries = new Set(
		sources.flatMap((source) => source.coverage.countries),
	);
	const pool =
		holding.length > 0
			? holding
			: sources.filter((source) => covers(source, countries));
	const ranked = pool
		.map((source) => ({ source, rank: order.indexOf(source.datasetId) }))
		.filter(({ rank }) => rank >= 0)
		.sort((left, right) => left.rank - right.rank);
	return ranked[0]?.source;
};

/**
 * Select the current source partition without making catalogue order part of
 * the public API.  A newer source-boundary vintage wins; within it the source's
 * last declared period wins.  Two datasets on that same current partition are
 * chosen between by the measure's reviewed dataset order, and left ambiguous,
 * so callers have to name datasetId, where it has none.
 */
export const defaultSource = (
	measure: SourceChoiceMeasure,
	query: SourceQuery,
	periods: string[] = query.period ? [query.period] : [],
	includePeriod = true,
	holds?: HoldsArea,
): DefaultedSource | undefined => {
	const candidates = measure.sources.filter(
		(source) =>
			(query.geography == null ||
				source.sourceGeography.type === query.geography) &&
			(query.boundaryYear == null ||
				String(source.sourceGeography.boundaryYear) ===
					query.boundaryYear) &&
			(query.datasetId == null || source.datasetId === query.datasetId) &&
			periods.every((period) => source.periods.includes(period)),
	);
	if (candidates.length === 0) return undefined;
	// Geographies are not newer or older than one another: a ranking of
	// constituencies is no more current than one of local authorities. So
	// the geography is chosen only when the measure leaves no choice.
	if (
		query.geography == null &&
		new Set(candidates.map((source) => source.sourceGeography.type)).size >
			1
	)
		return undefined;
	const newestYear = Math.max(
		...candidates.map((source) => source.sourceGeography.boundaryYear),
	);
	const current = candidates.filter(
		(source) => source.sourceGeography.boundaryYear === newestYear,
	);
	// More than one data product can legitimately share a geography and source
	// vintage.  It is not safe to choose one merely because it happened to be
	// listed first in the catalogue, so only a reviewed order chooses.
	const source = preferredSource(measure, current, holds);
	if (!source) return undefined;
	const chosenDataset =
		query.datasetId == null &&
		new Set(current.map((candidate) => candidate.datasetId)).size > 1;
	const period = query.period ?? source.periods.at(-1);
	if (!period) return undefined;
	return {
		source,
		period,
		geography: source.sourceGeography.type,
		boundaryYear: String(source.sourceGeography.boundaryYear),
		defaulted: {
			...(includePeriod && query.period == null ? { period } : {}),
			...(query.geography == null
				? { geography: source.sourceGeography.type }
				: {}),
			...(query.boundaryYear == null
				? { boundaryYear: source.sourceGeography.boundaryYear }
				: {}),
			...(chosenDataset ? { datasetId: source.datasetId } : {}),
		},
	};
};

/** Each partition a measure publishes, for a refusal that asks for one. */
export const publishedPartitions = (measure: Pick<Measure, "sources">) =>
	measure.sources
		.map(
			(source) =>
				`geography=${source.sourceGeography.type}&codeYear=${source.sourceGeography.boundaryYear} (${source.periods.length} period${source.periods.length === 1 ? "" : "s"})`,
		)
		.join("; ");
