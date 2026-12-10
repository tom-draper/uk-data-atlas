import { publicSeriesMeasure } from "../dimensions/publicSeriesMeasure.ts";
import type { RouteRequestFor } from "../runtime/index.ts";
import { type ApiResponse, type Envelope } from "../runtime/index.ts";
import { weightAggregate } from "../aggregation/aggregateWeighting";
import { buildAggregateResponse } from "../aggregation/aggregateResponse";
import { parseAggregateQuery } from "../aggregation/aggregateQuery";
import { readAggregateObservations } from "../aggregation/aggregateObservations";
import {
	resolveAggregationLocation,
	validateAggregationLocationSource,
} from "../aggregation/aggregationLocation";
import { resolveAggregationMeasure } from "../aggregation/aggregationMeasure";
import { resolveAggregationPartition } from "../aggregation/aggregationPartition";
import { prepareAggregateTarget } from "../aggregation/aggregatePreparation";
import { statedDefaults } from "./dataDefaults";

/** Observations summed over a country, region or named location, with the coverage the total rests on. */
export const aggregateValue = ({
	context,
	releaseId,
	parsedUrl,
	segments,
	series,
}: RouteRequestFor<
	| "area"
	| "crosswalk"
	| "indexedPathSteps"
	| "relationshipPath"
	| "places"
	| "missingRequirement"
	| "namedLocation"
	| "areaCodes"
	| "reconcileMembersForYear"
	| "countryIdentity"
>): ApiResponse => {
	const { dataCatalog, measureObservations } = context;
	const measureId = series?.catalogueMeasure.id ?? (segments[2] as string);
	const resolvedMeasure = resolveAggregationMeasure({
		dataCatalog,
		measureId,
		selectedMeasure: series?.catalogueMeasure,
	});
	if ("status" in resolvedMeasure) return resolvedMeasure;
	const {
		dataCatalog: availableDataCatalog,
		measure,
		weightedAggregation,
	} = resolvedMeasure;
	const query = parseAggregateQuery({
		parsedUrl,
		measureId,
		measure,
		geographyResolver: context.geographyResolver,
	});
	if ("status" in query) return query;
	const {
		period,
		geography,
		boundaryYear,
		locationId,
		areaCode,
		targetGeography,
		targetCode,
		crosswalkId,
		pathId,
		from,
		defaulted,
	} = query;
	const resolvedLocation = resolveAggregationLocation({
		locationId,
		geographyResolver: context.geographyResolver,
	});
	if (resolvedLocation && "status" in resolvedLocation)
		return resolvedLocation;
	const location = resolvedLocation;
	// The query parser has established these are present; which partition they
	// name is the resolver's to decide.
	const partition = resolveAggregationPartition({
		context,
		measureId,
		measure,
		seriesKey: series?.id,
		period: period!,
		geography: geography!,
		boundaryYear: boundaryYear!,
		targetCode,
		targetGeography,
		crosswalkId,
		pathId,
		sourceRelease: from?.boundaryRelease ?? null,
	});
	if ("status" in partition) return partition;
	const { source, compatibleReleases, regional } = partition;
	const locationSourceError = validateAggregationLocationSource({
		location,
		source,
	});
	if (locationSourceError) return locationSourceError;
	const numericObservationResult = readAggregateObservations({
		measureId,
		source,
		period: period as string,
		artifacts: {
			measureObservations,
			seriesKey: series?.id,
		},
	});
	if ("status" in numericObservationResult) return numericObservationResult;
	const { observations, records: numericRecords } = numericObservationResult;
	const preparedAggregate = prepareAggregateTarget({
		records: numericRecords,
		location,
		regional,
		areaCode,
		geographyResolver: context.geographyResolver,
		compatibleReleases,
		sourceGeography: source.sourceGeography,
	});
	if ("status" in preparedAggregate) return preparedAggregate;
	const { aggregate, locationCoverage, coverage } = preparedAggregate;
	const weighted = weightAggregate({
		context,
		dataCatalog: availableDataCatalog,
		measure,
		measureId,
		weightedAggregation,
		period: period as string,
		source,
		aggregate,
		location,
		regional,
		areaCode,
	});
	if ("status" in weighted) return weighted;
	const { value: aggregateValue, weighting } = weighted;
	const response = buildAggregateResponse({
		releaseId,
		measure: publicSeriesMeasure(
			measure,
			series,
			segments[2]!,
			availableDataCatalog,
			context.measureDimensions,
		),
		measureId: series ? segments[2]! : measureId,
		source,
		period: period as string,
		observations,
		aggregateValue,
		aggregate,
		location,
		regional,
		weighting,
		weightDescription: weightedAggregation?.weight.description,
		locationCoverage,
		coverage,
		geographyResolver: context.geographyResolver,
		areaCode,
	});
	if (response.status !== 200 || Object.keys(defaulted).length === 0)
		return response;
	const body = response.body as Envelope<Record<string, unknown>>;
	return {
		...response,
		body: { ...body, data: { ...body.data, ...statedDefaults(defaulted) } },
	};
};
