import {
	measureSeriesKeySourceKey,
	type HoldsArea,
	type Measure,
	type MeasureSource,
} from "@uk-data-atlas/measures";
import { cursorScope } from "../http/pagination";
import { defaultSource, type DefaultedSource } from "./dataDefaults";
import {
	resolveObservations,
	type ObservationPlan,
	type Resolution,
} from "../observationResolution/observationPlan";
import type { RouteContextFor } from "../runtime/index.ts";

export const sourceCursorScope = (
	releaseId: string,
	segments: readonly string[],
	seriesKey: string,
	source: MeasureSource,
	...selection: (string | number | null | undefined)[]
) =>
	cursorScope(
		releaseId,
		segments,
		measureSeriesKeySourceKey(seriesKey, source),
		...selection,
	);

type SourceQuery = {
	period?: string | null;
	geography?: string | null;
	boundaryYear?: string | null;
	datasetId?: string | null;
};

export type SourcePartitionSelection =
	| {
			kind: "selected";
			defaults: DefaultedSource | undefined;
			period: string | null;
			geography: string;
			boundaryYear: string;
			plan: ObservationPlan;
	  }
	| {
			kind: "incomplete";
			defaults: DefaultedSource | undefined;
			period: string | null;
			geography: string | null;
			boundaryYear: string | null;
	  }
	| {
			kind: "refusal";
			defaults: DefaultedSource | undefined;
			resolution: Extract<Resolution, { kind: "refusal" }>;
	  };

/**
 * The newest code vintage that holds the area, when it is not the newest one
 * the measure is published in on that geography.
 */
export const vintageHolding = (
	measure: Measure,
	geography: string,
	datasetId: string | null,
	holds: HoldsArea,
): string | undefined => {
	const sources = measure.sources.filter(
		(source) =>
			source.sourceGeography.type === geography &&
			(datasetId === null || source.datasetId === datasetId),
	);
	const years = [
		...new Set(
			sources.map((source) => source.sourceGeography.boundaryYear),
		),
	].sort((left, right) => right - left);
	if (years.length < 2) return undefined;
	const year = years.find((candidate) =>
		sources.some(
			(source) =>
				source.sourceGeography.boundaryYear === candidate &&
				holds(source),
		),
	);
	return year === undefined || year === years[0] ? undefined : String(year);
};

/** Apply shared defaults, then resolve exactly the partition those defaults name. */
export const selectSourcePartition = ({
	context,
	measure,
	query,
	periods = query.period ? [query.period] : [],
	periodsForResolution,
	includePeriod = true,
	holds,
}: {
	context: RouteContextFor<never>;
	measure: Measure;
	query: SourceQuery;
	periods?: string[];
	/** Defaults may select a period that the resolver must then verify. */
	periodsForResolution?: (period: string | null) => string[];
	includePeriod?: boolean;
	/** Whether a source holds the one area asked about, so a preferred dataset that does is chosen. */
	holds?: HoldsArea;
}): SourcePartitionSelection => {
	const defaults = defaultSource(
		measure,
		query,
		periods,
		includePeriod,
		holds,
	);
	const period = query.period ?? defaults?.period ?? null;
	const geography = query.geography ?? defaults?.geography ?? null;
	const boundaryYear = query.boundaryYear ?? defaults?.boundaryYear ?? null;
	if (!geography || !boundaryYear)
		return {
			kind: "incomplete",
			defaults,
			period,
			geography,
			boundaryYear,
		};
	const resolution = resolveObservations(context, {
		measureId: measure.id,
		measure,
		periods: periodsForResolution?.(period) ?? periods,
		geography,
		boundaryYear,
		datasetId: query.datasetId,
		holds,
	});
	return resolution.kind === "refusal"
		? { kind: "refusal", defaults, resolution }
		: {
				kind: "selected",
				defaults,
				period,
				geography,
				boundaryYear,
				plan: resolution.plan,
			};
};
