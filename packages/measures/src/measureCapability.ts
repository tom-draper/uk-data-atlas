import type { ConversionMethod } from "./conversion.ts";
import { areaMeasureSources } from "./areaResources.ts";
import { notBuilt, unsupported } from "@uk-data-atlas/areas";
import {
	areasOutsideCrosswalk,
	observationConversionCoverage,
} from "./conversion.ts";
import { isNumericObservation, type DataCatalog } from "./dataCatalog.ts";
import { measureCoverage } from "./measureCoverage.ts";
import { observationsFor, observedAreasFor } from "./observationArtifacts.ts";
import type { MeasureContext } from "./measureContext.ts";
import type { MeasureDimensions } from "./measureDimensionsLoader.ts";
import { releaseKey } from "@uk-data-atlas/geography";
import { publicSeries } from "./dimensionCatalogue.ts";
import { measureSeriesKey } from "./measureDimensions.ts";

export type MeasureCapabilityContext = Omit<
	MeasureContext,
	"geographyResolver"
> & {
	measureDimensions?: MeasureDimensions;
	geographyResolver: Pick<
		MeasureContext["geographyResolver"],
		"crosswalkSummaries" | "crosswalk" | "missingRequirement"
	>;
};

type Measure = DataCatalog["measures"][number];
type Target = { geography: string; boundaryRelease: string; code?: string };

export type MeasureConversionPath = {
	crosswalk: { id: string; method: string; quality: string };
	source: {
		datasetId: string;
		geography: string;
		boundaryYear: number;
		period: string;
	};
	method: ConversionMethod;
	href: string;
};

export type MeasureCapability =
	| {
			status: "available" | "partial";
			reason?: string;
			sources: ReturnType<typeof areaMeasureSources> | ReleaseSource[];
	  }
	| {
			status: "requires-conversion";
			reason: string;
			conversions: MeasureConversionPath[];
	  }
	| { status: "unsupported" | "not-built"; reason: string };

type ReleaseSource = {
	dataset: { id: string; href: string };
	sourceGeography: Measure["sources"][number]["sourceGeography"];
	periods: string[];
	eligibleForCodeJoin: boolean;
	matchingSourceAreaShare: number;
	candidateOnlyAreaCount: number;
};

// Conversions are dry-run once per measure, source and crosswalk: the Atlas
// release a context serves never changes, so neither does the outcome. Only
// the path and the target codes it reaches are kept, not the values.
type DryRun = { path: MeasureConversionPath; targets: Set<string> } | null;
const dryRuns = new WeakMap<MeasureCapabilityContext, Map<string, DryRun>>();

type Coverage = ReturnType<typeof observationConversionCoverage>;

// A crosswalk is refused by any area it has no record for. A few are kept for
// each, since the next source to try it often lists one, and loading a
// crosswalk only to refuse it again is most of the cost of a dry run.
const OUTSIDE_AREAS_KEPT = 50;

// Most measures of a census list the same areas, and what a crosswalk makes
// of them depends on nothing else, so one dry run answers for them all.
const dryRunMemory = new WeakMap<
	MeasureCapabilityContext,
	{ coverages: Map<string, Coverage>; outside: Map<string, Set<string>> }
>();

/**
 * Dry runs of one source's period through any crosswalk. Its areas are read
 * once, when the first crosswalk needs them.
 */
const sourceConversions = (
	context: MeasureCapabilityContext,
	measure: Measure,
	source: Measure["sources"][number],
	period: string,
): ((crosswalkId: string) => Coverage) => {
	const artifacts = {
		measureObservations: context.measureObservations,
		seriesKey: measure.series && measureSeriesKey(measure.series),
	};
	let memory = dryRunMemory.get(context);
	if (!memory)
		dryRunMemory.set(
			context,
			(memory = { coverages: new Map(), outside: new Map() }),
		);
	const { coverages, outside } = memory;
	let areas: ReturnType<typeof observedAreasFor> | null = null;
	let listed: Array<{ areaCode: string }> | undefined;
	return (crosswalkId) => {
		if (areas === null) areas = observedAreasFor(source, period, artifacts);
		const key = areas && `${crosswalkId}/${areas.key}`;
		if (key && coverages.has(key)) return coverages.get(key);
		if (!areas || !key) {
			const crosswalk = context.geographyResolver.crosswalk(crosswalkId);
			const records = observationsFor(
				measure.id,
				source,
				period,
				artifacts,
			)?.records;
			return crosswalk && records?.every(isNumericObservation)
				? observationConversionCoverage(crosswalk, records)
				: undefined;
		}
		listed ??= areas.codes().map((areaCode) => ({ areaCode }));
		const refusing = outside.get(crosswalkId);
		let coverage: Coverage;
		if (!refusing || !listed.some((area) => refusing.has(area.areaCode))) {
			const crosswalk = context.geographyResolver.crosswalk(crosswalkId);
			coverage =
				crosswalk && observationConversionCoverage(crosswalk, listed);
			if (crosswalk && !coverage)
				outside.set(
					crosswalkId,
					new Set([
						...(refusing ?? []),
						...areasOutsideCrosswalk(
							crosswalk,
							listed,
							OUTSIDE_AREAS_KEPT,
						),
					]),
				);
		}
		coverages.set(key, coverage);
		return coverage;
	};
};

type CrosswalkSummaries = ReturnType<
	MeasureCapabilityContext["geographyResolver"]["crosswalkSummaries"]
>;

const crosswalksByEndpoint = new WeakMap<
	CrosswalkSummaries,
	Map<string, CrosswalkSummaries>
>();

const conversionCandidates = (summaries: CrosswalkSummaries) => {
	let index = crosswalksByEndpoint.get(summaries);
	if (index) return index;
	index = new Map();
	for (const summary of summaries) {
		const key = conversionEndpointKey(summary.from.geography, summary.to);
		const group = index.get(key);
		if (group) group.push(summary);
		else index.set(key, [summary]);
	}
	crosswalksByEndpoint.set(summaries, index);
	return index;
};

// Conversion can use a source from another vintage when its codes match.
const conversionEndpointKey = (sourceGeography: string, target: Target) =>
	`${sourceGeography}|${releaseKey(target.geography, target.boundaryRelease)}`;

/**
 * The conversions the convert route would accept onto a target: an extensive
 * measure, a crosswalk from the source partition's geography to the target
 * release, and a dry run of that exact conversion on the latest period that
 * does not refuse. A path is only offered once it is known to work.
 */
export const conversionCoverageOnto = (
	context: MeasureCapabilityContext,
	measure: Measure,
	target: Target,
): Array<{ path: MeasureConversionPath; targets: Set<string> }> => {
	if (context.geographyResolver.missingRequirement("crosswalks")) return [];
	const candidates = conversionCandidates(
		context.geographyResolver.crosswalkSummaries(),
	);
	let cache = dryRuns.get(context);
	if (!cache) {
		cache = new Map();
		dryRuns.set(context, cache);
	}
	return measure.sources.flatMap((source) => {
		const period = source.periods.at(-1);
		if (!period) return [];
		const coverageThrough = sourceConversions(
			context,
			measure,
			source,
			period,
		);
		return (
			candidates.get(
				conversionEndpointKey(source.sourceGeography.type, target),
			) ?? []
		).flatMap((summary) => {
			const key = [
				measure.id,
				source.datasetId,
				source.sourceGeography.type,
				source.sourceGeography.boundaryYear,
				period,
				summary.id,
			].join("/");
			if (!cache.has(key)) {
				const result = coverageThrough(summary.id);
				cache.set(
					key,
					result !== undefined
						? {
								path: {
									crosswalk: {
										id: summary.id,
										method: summary.method,
										quality: summary.quality,
									},
									source: {
										datasetId: source.datasetId,
										geography: source.sourceGeography.type,
										boundaryYear:
											source.sourceGeography.boundaryYear,
										period,
									},
									method: result.method,
									href: (() => {
										const series = context.dataCatalog
											? publicSeries(
													context.dataCatalog,
													context.measureDimensions,
													measure.id,
												)
											: {
													id: measure.id,
													dimensions: {},
												};
										const query = new URLSearchParams({
											period,
											geography:
												source.sourceGeography.type,
											codeYear: String(
												source.sourceGeography
													.boundaryYear,
											),
											...series.dimensions,
											crosswalk: summary.id,
										});
										return `/v1/data/${series.id}/convert?${query}`;
									})(),
								},
								targets: result.targets,
							}
						: null,
				);
			}
			const dryRun = cache.get(key);
			if (!dryRun) return [];
			if (target.code && !dryRun.targets.has(target.code)) return [];
			return [dryRun];
		});
	});
};

/** The conversions alone, for callers that do not need what each reaches. */
const conversionsOnto = (
	context: MeasureCapabilityContext,
	measure: Measure,
	target: Target,
): MeasureConversionPath[] =>
	conversionCoverageOnto(context, measure, target).map(({ path }) => path);

/**
 * Whether the Atlas can give a measure on a geography release, or for one
 * area of it, in the capability vocabulary.
 *
 * A source partition published on the release answers directly: in full when
 * every source code joins it and, for an area, the area has a value in every
 * period, and in part otherwise. With no such partition, a conversion that the
 * convert route accepts is offered instead. A measure whose values do not add
 * over areas is never converted.
 */
export const measureCapability = (
	context: MeasureCapabilityContext,
	measure: Measure,
	target: Target,
): MeasureCapability => {
	const { dataCatalog, measureCompatibilityInventory } = context;
	if (!dataCatalog || !measureCompatibilityInventory)
		return notBuilt(
			"Build the data catalogue and measure compatibility before describing a measure's capability.",
		);
	const coverage = measureCoverage(
		dataCatalog,
		measureCompatibilityInventory,
		measure.id,
	);
	const release = releaseKey(target.geography, target.boundaryRelease);
	if (target.code !== undefined) {
		const sources = areaMeasureSources(
			measure,
			coverage,
			target.geography,
			target.boundaryRelease,
			target.code,
			{
				measureObservations: context.measureObservations,
				indexed: true,
			},
		);
		if (sources.length > 0) {
			const periods = sources.flatMap((source) => source.periods);
			const present = periods.filter(
				(period) => period.availability === "present",
			);
			const joinable = sources.some(
				(source) => source.codeSetCompatibility.eligibleForCodeJoin,
			);
			if (present.length === periods.length && joinable)
				return { status: "available", sources };
			if (present.length > 0)
				return {
					status: "partial",
					reason: joinable
						? `The area has a value in ${present.length} of ${periods.length} published periods.`
						: `The source's codes only partly match ${release}, so values are not joined to it in full.`,
					sources,
				};
			return unsupported(
				`A source is published on ${release}, but it has no value for this area in any period, typically because it covers fewer countries.`,
			);
		}
	} else {
		const sources = (coverage?.sources ?? []).flatMap((covered) => {
			if (covered.sourceGeography.type !== target.geography) return [];
			const candidate = covered.boundaryCoverage.find(
				(entry) => entry.boundaryRelease === target.boundaryRelease,
			);
			return candidate
				? [
						{
							dataset: covered.dataset,
							sourceGeography: covered.sourceGeography,
							periods: covered.periods,
							eligibleForCodeJoin: candidate.eligibleForCodeJoin,
							matchingSourceAreaShare:
								candidate.matchingSourceAreaShare,
							candidateOnlyAreaCount:
								candidate.candidateOnlyAreaCount,
						},
					]
				: [];
		});
		if (sources.length > 0) {
			const complete = sources.find(
				(source) =>
					source.eligibleForCodeJoin &&
					source.candidateOnlyAreaCount === 0,
			);
			if (complete) return { status: "available", sources };
			return {
				status: "partial",
				reason: sources.some((source) => source.eligibleForCodeJoin)
					? `Every source value joins ${release}, but the release has areas the source gives no value for.`
					: `The source's codes only partly match ${release}.`,
				sources,
			};
		}
	}
	if (measure.aggregation.kind !== "extensive")
		return unsupported(
			`No source partition is published on ${release}, and this measure's values do not add over areas, so none is converted onto it.`,
		);
	const conversions = conversionsOnto(context, measure, target);
	if (conversions.length > 0)
		return {
			status: "requires-conversion",
			reason: `No source partition is published on ${release}; ${conversions.length === 1 ? "a published crosswalk converts one" : `${conversions.length} published crosswalks convert one`} onto it.`,
			conversions,
		};
	return unsupported(
		`No source partition is published on ${release}, and no published crosswalk converts one onto it${target.code ? " for this area" : ""}.`,
	);
};
