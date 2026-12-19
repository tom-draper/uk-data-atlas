import {
	isPostcodeAreaBasis,
	postcodeAreaBasisId,
	postcodeAreaCrosswalkOnBasis,
	type CrosswalkArtifact,
	type PostcodeAreaBasis,
	type PostcodeAreaBasisCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import { invalidQuery, problem, type ApiResponse } from "../runtime/index.ts";

export type ServedCrosswalk =
	CrosswalkArtifact | PostcodeAreaBasisCrosswalkArtifact;

type Resolver = { crosswalk(id: string): CrosswalkArtifact | undefined };

/**
 * The crosswalk an id names, with the basis an old postcode area id ending
 * `-by-<basis>` named, from before each basis was one crosswalk.
 */
export const crosswalkById = (
	resolver: Resolver,
	id: string,
): { crosswalk: CrosswalkArtifact; basis?: PostcodeAreaBasis } | undefined => {
	const crosswalk = resolver.crosswalk(id);
	if (crosswalk) return { crosswalk };
	const legacy = postcodeAreaBasisId(id);
	const merged = legacy && resolver.crosswalk(legacy.id);
	return merged?.method === "postcode-area-overlap"
		? { crosswalk: merged, basis: legacy!.basis }
		: undefined;
};

/**
 * The crosswalk an id and `basis` parameter name. A postcode area crosswalk
 * holds every basis; `basis`, or an old id ending `-by-<basis>`, serves one
 * of them in the shape its own crosswalk had.
 */
export const servedCrosswalk = (
	resolver: Resolver,
	id: string,
	basis: string | null,
): { crosswalk: ServedCrosswalk } | { problem: ApiResponse } => {
	const found = crosswalkById(resolver, id);
	if (!found)
		return {
			problem: problem(
				404,
				"Not Found",
				"No crosswalk matches that identity.",
			),
		};
	const { crosswalk, basis: named } = found;
	if (basis !== null) {
		if (crosswalk.method !== "postcode-area-overlap")
			return {
				problem: invalidQuery(
					"basis applies only to postcode-area-overlap crosswalks.",
				),
			};
		if (!isPostcodeAreaBasis(basis))
			return {
				problem: invalidQuery("basis must be postcodes or population."),
			};
		if (named !== undefined && named !== basis)
			return {
				problem: invalidQuery(
					`This crosswalk id names the ${named} basis; omit basis or request ${crosswalk.id}.`,
				),
			};
	}
	const selected = basis ?? named;
	if (selected === undefined || crosswalk.method !== "postcode-area-overlap")
		return { crosswalk };
	if (!crosswalk.weighting.bases.includes(selected as PostcodeAreaBasis))
		return {
			problem: invalidQuery(
				`This crosswalk is not weighted on ${selected}.`,
			),
		};
	return {
		crosswalk: postcodeAreaCrosswalkOnBasis(
			crosswalk,
			selected as PostcodeAreaBasis,
		),
	};
};
