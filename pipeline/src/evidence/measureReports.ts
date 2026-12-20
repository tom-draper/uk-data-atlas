import type { GeographyResolver } from "@uk-data-atlas/atlas-loader";
import {
	reconcileMeasure,
	type Measure,
	type MeasureReconciliation,
	type ReconciliationRouteRequest,
} from "@uk-data-atlas/catalogue/node";
import { coveragePlan } from "@uk-data-atlas/catalogue/node";
import { type MeasureContext } from "@uk-data-atlas/measures";

export const reconciliationEvidence = (
	context: MeasureContext,
	measure: Measure,
	selection: ReconciliationRouteRequest,
	period: string,
	precomputed?: MeasureReconciliation,
) => {
	const unavailable =
		context.geographyResolver.missingRequirement("crosswalks");
	if (unavailable) throw new Error(`Crosswalks unavailable: ${unavailable}`);
	const result =
		precomputed ?? reconcileMeasure(context, measure, selection, period);
	return "refusal" in result
		? {
				status: 422 as const,
				data: {
					type: "https://api.ukdataatlas.com/problems/operation-not-supported",
					title: "Operation Not Supported",
					status: 422,
					detail: result.refusal,
					code: "conversion_not_available",
				},
			}
		: { status: 200 as const, data: result };
};

export const coveragePlanEvidence = (
	context: MeasureContext & {
		geographyResolver: Pick<
			GeographyResolver,
			"hasAreaRelease" | "explainAreaAbsence"
		>;
	},
	measure: Measure,
	target: { geography: string; boundaryRelease: string },
	readAreas?: Parameters<typeof coveragePlan>[3],
) => {
	const unavailable = context.geographyResolver.missingRequirement("areas");
	if (unavailable)
		throw new Error(`Area identities unavailable: ${unavailable}`);
	if (
		!context.geographyResolver.hasAreaRelease(
			target.geography,
			target.boundaryRelease,
		)
	) {
		const { detail, ...absence } =
			context.geographyResolver.explainAreaAbsence(
				target.geography,
				target.boundaryRelease,
				"",
			) ?? {
				detail: "No compiled boundary registry is available to explain this area identity.",
			};
		return {
			status: 404 as const,
			data: {
				type: "https://api.ukdataatlas.com/problems/not-found",
				title: "Not Found",
				status: 404,
				detail,
				...absence,
			},
		};
	}
	const plan = coveragePlan(context, measure, target, readAreas);
	if (!plan) throw new Error("Measure coverage plan unavailable");
	return { status: 200 as const, data: plan };
};
