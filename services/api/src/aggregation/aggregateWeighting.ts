import type {
	DataCatalog,
	Measure,
	MeasureSource,
} from "@uk-data-atlas/catalogue/node";
import type { NamedLocation } from "@uk-data-atlas/places";
import type { AggregateMembers } from "./aggregation";
import type { AggregationTarget } from "./aggregationTarget";
import type { AvailableWeightedAggregation } from "./aggregationMeasure";
import type { AggregateWeighting } from "./aggregateResponse";
import { readWeightedSource } from "./weightedSource";
import { calculateWeightedAggregate } from "./weightedAggregation";
import type { RouteContextFor } from "../runtime/index.ts";
import { problem, type ApiResponse } from "../runtime/index.ts";

export type WeightedValue = { value: number; weighting?: AggregateWeighting };

/**
 * The aggregate's value: its sum, or for a weighted measure the mean of its
 * members under the published weights for the same source and period.
 */
export const weightAggregate = ({
	context,
	dataCatalog,
	measure,
	measureId,
	weightedAggregation,
	period,
	source,
	aggregate,
	location,
	regional,
	areaCode,
}: {
	context: RouteContextFor<never>;
	dataCatalog: DataCatalog;
	measure: Measure;
	measureId: string;
	weightedAggregation?: AvailableWeightedAggregation;
	period: string;
	source: MeasureSource;
	aggregate: AggregateMembers;
	location?: NamedLocation;
	regional?: AggregationTarget;
	areaCode: string | null;
}): WeightedValue | ApiResponse => {
	if (!weightedAggregation) return { value: aggregate.value };
	const weightMeasureId = weightedAggregation.weight.measureId;
	if (!weightMeasureId) {
		return problem(
			422,
			"Operation Not Supported",
			"This weighted measure does not publish a weight measure the API can aggregate with.",
			{ code: "aggregation_not_supported" },
		);
	}
	const weightedSource = readWeightedSource({
		context,
		dataCatalog,
		weightMeasureId,
		weightSeriesIdentity: measure.weightSeries,
		measureId,
		period,
		source,
		artifacts: {
			measureObservations: context.measureObservations,
		},
	});
	if ("status" in weightedSource) return weightedSource;
	const weightedAggregate = calculateWeightedAggregate({
		aggregate,
		weightRecords: weightedSource.records,
		location,
		regional,
		areaCode: areaCode as string,
	});
	if ("status" in weightedAggregate) return weightedAggregate;
	return {
		value: weightedAggregate.value,
		weighting: {
			measure: weightedSource.measure,
			source: weightedSource.source,
			observations: weightedSource.observations,
			total: weightedAggregate.totalWeight,
		},
	};
};
