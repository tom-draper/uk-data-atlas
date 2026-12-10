import {
	parseLookupRequest,
	type LookupRequest,
} from "../coordinates/pointLookup";
import { problem, type ApiResponse } from "../runtime/index.ts";
import type { PostcodePlacementContext } from "./areaProfilePostcodes";

export type ProfileRelease = {
	boundaryRelease: string;
	/** The lookup request with that release chosen, for placing points in it. */
	request: LookupRequest;
};

/**
 * The boundaries a custom area is drawn on: those in force at the end of the
 * code year, so the areas found carry codes of that year, unless a release
 * is pinned.
 */
export const selectProfileRelease = (
	context: PostcodePlacementContext,
	{
		geography,
		codeYear,
		release,
		placing,
	}: {
		geography: string;
		codeYear: string;
		release: string | null;
		/** What is being placed, for the refusal: "the postcodes". */
		placing: string;
	},
): ProfileRelease | ApiResponse => {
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
			`No ${geography} boundary release was in force at the end of ${codeYear} to place ${placing} in. Pin one as release=.`,
		);
	return { boundaryRelease: selected.boundaryRelease, request };
};
