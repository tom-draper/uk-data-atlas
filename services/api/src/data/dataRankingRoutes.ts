import { publicSeriesMeasure } from "../dimensions/publicSeriesMeasure.ts";
import { isNumericObservation } from "@uk-data-atlas/catalogue/node";
import { observationsFor } from "@uk-data-atlas/catalogue/node";
import { refused } from "../observationResolution/observationPlan";
import { rankingOf } from "./ranking";
import { sourceExactProvenance } from "./sourceExactProvenance.ts";
import { publishedPartitions, statedDefaults } from "./dataDefaults";
import { selectSourcePartition, sourceCursorScope } from "./sourcePartition";
import { paginate } from "../http/pagination";
import type { RouteRequestFor } from "../runtime/index.ts";
import {
	envelope,
	invalidQuery,
	problem,
	type ApiResponse,
} from "../runtime/index.ts";
import { choices, readChoice } from "../runtime/index.ts";
import { QUERY_RULES } from "../runtime/queryRules";

const RANKINGS = QUERY_RULES["GET /data/{measure-id}/rankings"];

/** Source-exact observations for one period, ranked with ties shared, in stable pages. */
export const handleDataRankingRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
	series: selectedSeries,
}: RouteRequestFor<never>): ApiResponse | undefined => {
	if (
		segments.length !== 4 ||
		segments[0] !== "v1" ||
		segments[1] !== "data" ||
		segments[3] !== "rankings"
	)
		return undefined;
	const { dataCatalog, measureObservations } = context;
	if (!dataCatalog) {
		return problem(
			503,
			"Catalogue Unavailable",
			"Build the data catalogue before retrieving source-exact rankings.",
		);
	}
	const measureId =
		selectedSeries?.catalogueMeasure.id ?? (segments[2] as string);
	const measure =
		selectedSeries?.catalogueMeasure ??
		dataCatalog.measures.find((candidate) => candidate.id === measureId);
	if (!measure) {
		return problem(
			404,
			"Not Found",
			"No published measure serves rankings at that path.",
		);
	}
	if (measure.valueKind === "categorical") {
		return problem(
			422,
			"Operation Not Supported",
			"Categorical measures have no numeric order to rank.",
		);
	}
	if (
		parsedUrl.searchParams.has("release") ||
		parsedUrl.searchParams.has("conversion") ||
		parsedUrl.searchParams.has("aggregate")
	) {
		return problem(
			422,
			"Operation Not Supported",
			"This source-exact ranking endpoint does not select geometry releases, convert observations or aggregate them.",
		);
	}
	const requested = {
		period: parsedUrl.searchParams.get("period"),
		geography: parsedUrl.searchParams.get("geography"),
		boundaryYear: parsedUrl.searchParams.get("codeYear"),
		datasetId: parsedUrl.searchParams.get("datasetId"),
	};
	const partition = selectSourcePartition({
		context,
		measure,
		query: requested,
		periodsForResolution: (period) => (period === null ? [] : [period]),
	});
	if (
		partition.kind === "incomplete" ||
		(partition.kind === "selected" && partition.period === null)
	)
		return invalidQuery(
			`${segments[2]} ranks areas within one source partition, and this query does not pick one: give geography, with codeYear or datasetId where it has several, and a period that partition publishes. Published partitions: ${publishedPartitions(measure)}.`,
		);
	if (partition.kind === "refusal")
		return refused(partition.resolution.refusal);
	const {
		defaults,
		period,
		plan: { source },
	} = partition;
	const observations = observationsFor(measureId, source, period as string, {
		measureObservations,
		seriesKey: selectedSeries?.id,
	});
	if (!observations) {
		return problem(
			503,
			"Catalogue Unavailable",
			`The observation artifact for ${segments[2]} is missing, or does not contain the catalogue's declared source period.`,
		);
	}
	const numericRecords = observations.records;
	if (!numericRecords.every(isNumericObservation)) {
		return problem(
			503,
			"Catalogue Unavailable",
			`The observation artifact for ${segments[2]} does not contain numeric records required for ranking.`,
		);
	}
	const order = readChoice(
		parsedUrl.searchParams.get("order"),
		RANKINGS.order,
	);
	if (!order) {
		return invalidQuery(`order must be ${choices(RANKINGS.order)}.`);
	}
	const page = paginate(parsedUrl, rankingOf(numericRecords, order), {
		keyOf: (record) => record.areaCode,
		subject: `${segments[2]} ranking`,
		scope: sourceCursorScope(
			releaseId,
			segments,
			selectedSeries?.id ?? measureId,
			source,
			period,
			order,
		),
	});
	if ("problem" in page) return page.problem;
	const publicMeasure = publicSeriesMeasure(
		measure,
		selectedSeries,
		segments[2]!,
		dataCatalog,
		context.measureDimensions,
	);
	return {
		status: 200,
		body: envelope(
			releaseId,
			{
				measure: publicMeasure,
				source,
				period,
				...statedDefaults(defaults?.defaulted),
				sourceGeography: source.sourceGeography,
				provenance: sourceExactProvenance({
					atlasRelease: releaseId,
					measure: publicMeasure,
					source,
					period: period as string,
					observations,
				}),
				ranking: {
					order,
					method: "competition",
					note: "Equal values share a rank; the following rank accounts for every preceding observation (for example 1, 1, 3).",
				},
				records: page.items,
			},
			page.nextCursor,
		),
	};
};
