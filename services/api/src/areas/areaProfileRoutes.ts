import type { Measure } from "@uk-data-atlas/catalogue/node";
import { defaultSource } from "@uk-data-atlas/measures";
import type { NamedLocation } from "@uk-data-atlas/places";
import { MAX_BATCH_VALUES } from "@uk-data-atlas/relationships";
import { aggregateLocationMembers } from "../aggregation/aggregation";
import { readAggregateObservations } from "../aggregation/aggregateObservations";
import { weightAggregate } from "../aggregation/aggregateWeighting";
import { resolveAggregationMeasure } from "../aggregation/aggregationMeasure";
import { resolveAggregationPartition } from "../aggregation/aggregationPartition";
import { sourceExactProvenance } from "../data/sourceExactProvenance.ts";
import { resolveDimensionRequest } from "../dimensions/dimensionRequests";
import { readBatchInput } from "../http/batchInput";
import { POSTCODE_NOTE } from "../places/postcodeRoutes";
import { compareWithBenchmark, readCompareTo } from "./areaProfileComparison";
import {
	placeProfilePostcodes,
	type PostcodePlacement,
	type PostcodePlacementContext,
} from "./areaProfilePostcodes";
import {
	readProfileShape,
	selectShapeAreas,
	type ShapeSelection,
	type ShapeSelectionContext,
} from "./areaProfileShapes";
import {
	envelope,
	invalidQuery,
	problem,
	type ApiResponse,
	type RequestBody,
	type RouteRequestFor,
} from "../runtime/index.ts";

const COMPARISON_NOTE =
	"Each comparison is the measure's value route answer for compareTo in the same period, at via. difference is the area's value minus the benchmark's and ratio the area's divided by it: for a count, the area's share of the benchmark's total when the area lies inside it; for a rate or mean, how many times the benchmark's it is.";

/** The most measures one profile reads. */
export const MAX_PROFILE_MEASURES = 25;

type ProfileRequest = RouteRequestFor<
	"area" | "crosswalk" | "indexedPathSteps" | "relationshipPath" | "places"
> & { context: PostcodePlacementContext & ShapeSelectionContext };
type ProfileContext = ProfileRequest["context"];

/** An optional array of strings from the body: absent reads as empty. */
const readOptionalInput = (
	body: RequestBody | undefined,
	field: string,
): string[] | ApiResponse => {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body?.text ?? "");
	} catch {
		parsed = undefined;
	}
	return typeof parsed === "object" && parsed !== null && !(field in parsed)
		? []
		: readBatchInput(body, field);
};

const unique = (values: string[]) => [
	...new Set(values.map((value) => value.trim()).filter(Boolean)),
];

type Refusal = { status: "refused"; code: string; detail: string };

/** A refusal for one measure, from the problem its own route would return. */
const refusalFrom = (response: ApiResponse): Refusal => {
	const body = response.body as { code?: unknown; detail?: unknown };
	return {
		status: "refused",
		code:
			typeof body.code === "string"
				? body.code
				: response.status === 404
					? "not_found"
					: response.status === 503
						? "unavailable"
						: "aggregation_not_supported",
		detail: typeof body.detail === "string" ? body.detail : "Refused.",
	};
};

/** The one series a profile reads for a measure. */
type ProfileSeries = {
	measure: Measure;
	publicId: string;
	seriesKey: string;
	dimensions: Record<string, string>;
	/** The dataset, where several publish the same measure and members. */
	datasetId?: string;
};

/** The catalogue measure, and series, a measure id or reviewed alias names. */
const resolveTerm = (
	context: ProfileContext,
	term: string,
	geography: string,
): ProfileSeries | ApiResponse => {
	// Read as the measure's own value route reads its path, so an alias is
	// followed and a single series chosen exactly as there.
	const url = new URL(
		`http://localhost/v1/data/${encodeURIComponent(term)}/value`,
	);
	url.searchParams.set("geography", geography);
	const resolution = resolveDimensionRequest(
		url.pathname + url.search,
		context,
	);
	if (resolution.kind === "problem") return resolution.response;
	if (resolution.kind === "series")
		return {
			measure: resolution.series.catalogueMeasure,
			publicId: resolution.reading.measure.id,
			seriesKey: resolution.series.id,
			dimensions: resolution.series.dimensions,
			...(resolution.series.datasetId
				? { datasetId: resolution.series.datasetId }
				: {}),
		};
	if (resolution.kind === "breakdown")
		return problem(
			409,
			"Ambiguous Measure",
			`${resolution.reading.measure.id} has ${resolution.entries.length} series, and a profile combines one. Name a measure that has no dimensions, or a reviewed alias for one series.`,
			{ code: "ambiguous_dimension" },
		);
	return problem(
		404,
		"Not Found",
		`No published measure ${term}. GET /v1/measures lists them.`,
	);
};

/** One measure summed, or averaged under its published weights, over the codes. */
const profileMeasure = ({
	context,
	releaseId,
	resolved,
	geography,
	codeYear,
	period: requestedPeriod,
	area,
}: {
	context: ProfileContext;
	releaseId: string;
	resolved: ProfileSeries;
	geography: string;
	codeYear: string;
	period: string | null;
	area: NamedLocation;
}) => {
	const { publicId, seriesKey, dimensions } = resolved;
	const named = {
		measure: publicId,
		...(Object.keys(dimensions).length > 0 ? { dimensions } : {}),
		label: resolved.measure.label,
	};
	const aggregation = resolveAggregationMeasure({
		dataCatalog: context.dataCatalog,
		measureId: resolved.measure.id,
		selectedMeasure: resolved.measure,
	});
	if ("status" in aggregation)
		return { ...named, ...refusalFrom(aggregation) };
	const { dataCatalog, measure, weightedAggregation } = aggregation;
	const chosen = defaultSource(measure, {
		period: requestedPeriod,
		geography,
		boundaryYear: codeYear,
		datasetId: null,
	});
	if (!chosen)
		return {
			...named,
			status: "refused" as const,
			code: "no_matching_source",
			detail: `${publicId} is not published on ${codeYear} ${geography} codes${requestedPeriod ? ` for ${requestedPeriod}` : ""}. GET /v1/measures/${publicId} lists its sources.`,
		};
	const period = requestedPeriod ?? chosen.period;
	const measureId = measure.id;
	const partition = resolveAggregationPartition({
		context,
		measureId,
		measure,
		seriesKey,
		period,
		geography,
		boundaryYear: codeYear,
		targetCode: null,
		targetGeography: null,
		crosswalkId: null,
		pathId: null,
		sourceRelease: null,
	});
	if ("status" in partition) return { ...named, ...refusalFrom(partition) };
	const { source } = partition;
	const read = readAggregateObservations({
		measureId,
		source,
		period,
		artifacts: {
			measureObservations: context.measureObservations,
			seriesKey,
		},
	});
	if ("status" in read) return { ...named, ...refusalFrom(read) };
	const aggregate = aggregateLocationMembers(area, read.records);
	// A code the partition does not publish would leave the sum short, so
	// the measure is refused rather than answered for part of the area.
	if (aggregate.unresolvedMemberCodes.length > 0)
		return {
			...named,
			status: "refused" as const,
			code: "partial_coverage",
			detail: `${aggregate.unresolvedMemberCodes.length} of the ${area.memberCodes.length} codes ${aggregate.unresolvedMemberCodes.length === 1 ? "has" : "have"} no ${period} value in this partition, so no partial ${weightedAggregation ? "mean" : "sum"} was calculated.`,
			codesWithoutValue: aggregate.unresolvedMemberCodes,
		};
	const weighted = weightAggregate({
		context,
		dataCatalog,
		measure,
		measureId,
		weightedAggregation,
		period,
		source,
		aggregate,
		location: area,
		areaCode: null,
	});
	if ("status" in weighted) return { ...named, ...refusalFrom(weighted) };
	return {
		...named,
		status: "answered" as const,
		value: weighted.value,
		period,
		periodDefaulted: requestedPeriod === null,
		operation: weighted.weighting ? "weighted-mean" : "sum",
		inputRecordCount: aggregate.members.length,
		...(weighted.weighting
			? {
					weight: {
						measure: weighted.weighting.measure.id,
						description:
							weightedAggregation?.weight.description ?? "",
						total: weighted.weighting.total,
					},
				}
			: {}),
		provenance: sourceExactProvenance({
			atlasRelease: releaseId,
			measure,
			source,
			period,
			observations: read.observations,
		}),
	};
};

/**
 * A profile of an area the caller defines as a list of codes, postcodes or a
 * drawn shape, each selecting whole areas of one geography: each measure
 * summed over them, or for a rate or mean rebuilt from its published weights.
 * Nothing is apportioned or estimated, so a measure that cannot be combined
 * exactly is refused with its reason while the others are answered.
 */
export const handleAreaProfileRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
	method,
	body,
	dispatch,
}: ProfileRequest): ApiResponse | undefined => {
	if (
		segments.length !== 2 ||
		segments[0] !== "v1" ||
		segments[1] !== "areas:profile"
	)
		return undefined;
	if (method !== "POST")
		return problem(
			405,
			"Method Not Allowed",
			"POST a JSON body with a measures array, and codes or postcodes arrays or a polygon or circle naming the area, to profile it.",
		);
	const geography = parsedUrl.searchParams.get("geography")?.trim();
	const codeYear = parsedUrl.searchParams.get("codeYear")?.trim();
	const period = parsedUrl.searchParams.get("period")?.trim() || null;
	const release = parsedUrl.searchParams.get("release")?.trim() || null;
	if (!geography || !codeYear)
		return invalidQuery(
			"geography and codeYear are required: the codes are all of one geography as drawn in one year, such as geography=lsoa&codeYear=2021.",
		);
	if (!/^\d{4}$/.test(codeYear))
		return invalidQuery("codeYear must be a four-digit year.");
	const postedCodes = readOptionalInput(body, "codes");
	if (!Array.isArray(postedCodes)) return postedCodes;
	const postedPostcodes = readOptionalInput(body, "postcodes");
	if (!Array.isArray(postedPostcodes)) return postedPostcodes;
	const postedMeasures = readBatchInput(body, "measures");
	if (!Array.isArray(postedMeasures)) return postedMeasures;
	const shape = readProfileShape(body);
	if (shape && "status" in shape) return shape;
	const compareTo = readCompareTo(body);
	if (compareTo !== null && typeof compareTo !== "string") return compareTo;
	const postcodeInputs = unique(postedPostcodes);
	const measures = unique(postedMeasures);
	const listed = postcodeInputs.length + unique(postedCodes).length;
	if (shape && listed > 0)
		return invalidQuery(
			"A shape selects the whole area, so it is not combined with codes or postcodes.",
		);
	if (!shape && listed === 0)
		return invalidQuery(
			"codes, postcodes, a polygon or a circle must name the area.",
		);
	if (release && !shape && postcodeInputs.length === 0)
		return invalidQuery(
			"release chooses the boundaries postcodes or a shape are placed on, so it is read only with them.",
		);
	let selection: ShapeSelection | undefined;
	if (shape) {
		const selected = selectShapeAreas(context, {
			shape,
			geography,
			codeYear,
			release,
		});
		if ("status" in selected) return selected;
		selection = selected;
	}
	let placement: PostcodePlacement | undefined;
	if (postcodeInputs.length > 0) {
		const placed = placeProfilePostcodes(context, {
			inputs: postcodeInputs,
			geography,
			codeYear,
			release,
		});
		if ("status" in placed) return placed;
		placement = placed;
	}
	const codes = unique([
		...postedCodes,
		...(selection?.codes ?? []),
		...(placement?.postcodes.map(({ code }) => code) ?? []),
	]);
	const duplicatesRemoved =
		postedCodes.length +
		(selection?.codes.length ?? 0) +
		(placement?.postcodes.length ?? 0) -
		codes.length;
	if (codes.length > MAX_BATCH_VALUES)
		return invalidQuery(
			`At most ${MAX_BATCH_VALUES} codes make one area; this one has ${codes.length}.`,
		);
	if (measures.length === 0)
		return invalidQuery("measures must name at least one measure.");
	if (measures.length > MAX_PROFILE_MEASURES)
		return invalidQuery(
			`At most ${MAX_PROFILE_MEASURES} measures can be profiled at once; this request has ${measures.length}.`,
		);
	if (!context.dataCatalog)
		return problem(
			503,
			"Catalogue Unavailable",
			"Build the data catalogue before profiling an area.",
		);
	// The codes stand in for a curated location's members, so the sum and
	// weighted mean read them exactly as they read a named location's.
	const area: NamedLocation = {
		id: "custom",
		label: "the custom area",
		kind: "editorial-grouping",
		definitionRevision: 0,
		memberGeography: geography,
		memberCodes: codes,
		validity: { from: null, to: null },
		bbox: [0, 0, 0, 0],
	};
	const results = measures.map((term) => {
		const resolved = resolveTerm(context, term, geography);
		if ("status" in resolved)
			return { measure: term, ...refusalFrom(resolved) };
		const result = profileMeasure({
			context,
			releaseId,
			resolved,
			geography,
			codeYear,
			period,
			area,
		});
		return compareTo !== null && result.status === "answered"
			? {
					...result,
					comparison: compareWithBenchmark({
						dispatch,
						series: resolved,
						compareTo,
						period: result.period,
						value: result.value,
					}),
				}
			: result;
	});
	const answered = results.filter(
		(result) => result.status === "answered",
	).length;
	return {
		status: 200,
		body: envelope(releaseId, {
			area: {
				geography,
				codeYear: Number(codeYear),
				codes,
				...(duplicatesRemoved > 0 ? { duplicatesRemoved } : {}),
				...(placement
					? {
							boundaryRelease: placement.boundaryRelease,
							postcodes: placement.postcodes,
						}
					: {}),
				...(selection
					? {
							boundaryRelease: selection.boundaryRelease,
							shape: selection.shape,
						}
					: {}),
			},
			...(period ? { period } : {}),
			...(compareTo !== null ? { compareTo } : {}),
			summary: {
				measures: results.length,
				answered,
				refused: results.length - answered,
			},
			results,
			note: "Counts are summed over the codes and rates or means rebuilt from their published weights, so every value is exact. A measure the codes cannot be combined for, such as a median or a rank, or one without a value for every code, is refused with its reason. /v1/areas:validate checks codes before they are profiled.",
			...(compareTo !== null ? { comparisonNote: COMPARISON_NOTE } : {}),
			...(placement
				? {
						postcodeNote: POSTCODE_NOTE,
						postcodeSource: placement.source,
					}
				: {}),
		}),
	};
};
