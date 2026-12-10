import { compactPostcode } from "@uk-data-atlas/geography";
import {
	postcodeLookupPoint,
	type PostcodeRecord,
} from "@uk-data-atlas/places/postcodes";
import { locatePoints, parseLookupRequest } from "../coordinates/pointLookup";
import {
	MAX_BATCH_POSTCODES,
	postcodeOutcome,
	postcodeSourceSummary,
	type PostcodeSourceSummary,
} from "../places/postcodeRoutes";
import {
	invalidQuery,
	problem,
	requireGeography,
	type ApiResponse,
	type RouteContext,
	type RouteRequestFor,
} from "../runtime/index.ts";

export type PostcodePlacementContext = (RouteRequestFor<
	| "missingRequirement"
	| "boundaryRelease"
	| "hasAreaRelease"
	| "selectReleaseForDate"
	| "explainAreaAbsence"
	| "containingAreas"
	| "containingCodes"
	| "releaseGeometrySource"
	| "boundaryReleasesFor"
> & { context: { postcodes: RouteContext["postcodes"] } })["context"];

export type PlacedPostcode = {
	input: string;
	postcode: string;
	code: string;
	nearBoundary: boolean;
};

export type PostcodePlacement = {
	boundaryRelease: string;
	postcodes: PlacedPostcode[];
	source: PostcodeSourceSummary;
};

type Unplaced = { input: string; status: string; detail: string };

/**
 * Each postcode placed, by its directory centroid, in one area of the
 * geography. The boundaries are those in force at the end of the code year
 * unless a release is pinned. A postcode that cannot be placed in exactly
 * one area refuses the whole request, so a total never leaves one out.
 */
export const placeProfilePostcodes = (
	context: PostcodePlacementContext,
	{
		inputs,
		geography,
		codeYear,
		release,
	}: {
		inputs: string[];
		geography: string;
		codeYear: string;
		release: string | null;
	},
): PostcodePlacement | ApiResponse => {
	if (inputs.length > MAX_BATCH_POSTCODES)
		return invalidQuery(
			`At most ${MAX_BATCH_POSTCODES} postcodes can be placed in one profile; this one has ${inputs.length}.`,
		);
	const { geographyResolver } = context;
	const unavailable =
		requireGeography(geographyResolver, "postcodes") ??
		requireGeography(geographyResolver, "geometry");
	if (unavailable) return unavailable;
	const request = parseLookupRequest(
		context,
		new URLSearchParams(
			release
				? { geography, release }
				: { geography, date: `${codeYear}-12` },
		),
	);
	if ("status" in request) return request;
	const selected = request.releases[0]!;
	if (selected.status === "ambiguous-release")
		return problem(409, "Ambiguous Release", selected.detail, {
			code: "ambiguous_release",
			choices: selected.choices ?? [],
		});
	if (selected.status !== "selected")
		return problem(
			422,
			"No Boundary Release",
			`No ${geography} boundary release was in force at the end of ${codeYear} to place the postcodes in. Pin one as release=.`,
		);
	const outcomes = inputs.map((input) => postcodeOutcome(context, input));
	const found = outcomes.flatMap((outcome, index) =>
		outcome.status === "found" && outcome.record.centroid
			? [{ index, record: outcome.record }]
			: [],
	);
	const located = locatePoints(
		geographyResolver,
		context.postcodes,
		request,
		found.map(({ record }) => postcodeLookupPoint(record.centroid!)),
		found.map(({ record }) => compactPostcode(record.postcode)),
	);
	const placedAt = new Map<number, PlacedPostcode>();
	const unplaced: Unplaced[] = [];
	found.forEach(({ index, record }, at) => {
		const result = located[at]?.results[0];
		const match = result?.matches.length === 1 ? result.matches[0] : null;
		if (result?.status === "matched" && match)
			placedAt.set(index, {
				input: inputs[index]!,
				postcode: (record as PostcodeRecord).postcode,
				code: match.code,
				nearBoundary: match.nearBoundary,
			});
		else
			unplaced.push({
				input: inputs[index]!,
				status: result?.status ?? "no-match",
				detail:
					result?.detail ??
					(result && result.matches.length > 1
						? `The centroid lies in ${result.matches.length} ${geography} areas.`
						: `The centroid lies in no ${geography} area of ${selected.boundaryRelease}.`),
			});
	});
	outcomes.forEach((outcome, index) => {
		if (outcome.status !== "found")
			unplaced.push({
				input: inputs[index]!,
				status: outcome.status,
				detail: outcome.detail,
			});
		else if (!outcome.record.centroid)
			unplaced.push({
				input: inputs[index]!,
				status: "not-placed",
				detail: "The directory gives this postcode no grid reference, so it cannot be placed in any area.",
			});
	});
	if (unplaced.length > 0)
		return problem(
			422,
			"Postcodes Not Placed",
			`${unplaced.length} of the ${inputs.length} postcodes could not be placed in one ${geography} area, so no profile was calculated without ${unplaced.length === 1 ? "it" : "them"}.`,
			{
				rejectedCount: unplaced.length,
				rejected: unplaced.sort(
					(left, right) =>
						inputs.indexOf(left.input) -
						inputs.indexOf(right.input),
				),
			},
		);
	return {
		boundaryRelease: selected.boundaryRelease,
		postcodes: inputs.map((_, index) => placedAt.get(index)!),
		source: postcodeSourceSummary(context),
	};
};
