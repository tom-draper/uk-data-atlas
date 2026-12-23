import { sha256 } from "@uk-data-atlas/artifacts";
import type { PostcodeAreaBasis } from "./crosswalkInventory.ts";
import type {
	PostcodeAreaBasisCrosswalkArtifact,
	PostcodeAreaCrosswalkArtifact,
} from "./crosswalkTypes.ts";

/**
 * A postcode area crosswalk holds its weights on every basis in one artifact.
 * Before it did, each basis was a crosswalk of its own, with an id ending
 * `-by-<basis>`; those ids are still served, as a view of one basis.
 */

export const POSTCODE_AREA_BASES: readonly PostcodeAreaBasis[] = [
	"postcodes",
	"population",
];

export const isPostcodeAreaBasis = (
	value: string,
): value is PostcodeAreaBasis =>
	(POSTCODE_AREA_BASES as readonly string[]).includes(value);

/** The merged crosswalk and basis an old `-by-<basis>` id names, if it is one. */
export const postcodeAreaBasisId = (
	id: string,
): { id: string; basis: PostcodeAreaBasis } | undefined => {
	const match =
		/^(postcode-(?:district|sector)-.+)-by-(postcodes|population)$/.exec(
			id,
		);
	return match
		? { id: match[1]!, basis: match[2] as PostcodeAreaBasis }
		: undefined;
};

const views = new WeakMap<
	PostcodeAreaCrosswalkArtifact,
	Map<PostcodeAreaBasis, PostcodeAreaBasisCrosswalkArtifact>
>();

/**
 * One basis of a postcode area crosswalk, in the shape its own crosswalk had:
 * sources with no overlap on the basis are left out, and a source's coverage
 * is the sum of its targets' source shares.
 */
export const postcodeAreaCrosswalkOnBasis = (
	crosswalk: PostcodeAreaCrosswalkArtifact,
	basis: PostcodeAreaBasis,
): PostcodeAreaBasisCrosswalkArtifact => {
	let cached = views.get(crosswalk);
	if (!cached) views.set(crosswalk, (cached = new Map()));
	const held = cached.get(basis);
	if (held) return held;
	const { bases: _bases, ...weighting } = crosswalk.weighting;
	const records = crosswalk.records.flatMap(({ source, targets }) => {
		const onBasis = targets.flatMap(({ code, labels, bases }) => {
			const weight = bases[basis];
			return weight
				? [
						{
							code,
							labels,
							weight: weight.weight,
							[basis]: weight.overlap,
							sourceShare: weight.sourceShare,
							targetShare: weight.targetShare,
						},
					]
				: [];
		});
		if (onBasis.length === 0) return [];
		return [
			{
				source: {
					code: source.code,
					labels: source.labels,
					...(basis === "population"
						? { population: source.population }
						: {}),
					coverage: Math.min(
						1,
						onBasis.reduce(
							(sum, { sourceShare }) => sum + sourceShare,
							0,
						),
					),
				},
				targets: onBasis,
			},
		];
	});
	const { contentHash: _contentHash, ...rest } = crosswalk;
	const artifact = {
		...rest,
		id: `${crosswalk.id}-by-${basis}`,
		weighting: { ...weighting, basis },
		validation: {
			...crosswalk.validation,
			splitSourceCount: records.filter(
				({ targets }) => targets.length > 1,
			).length,
		},
		records,
	};
	const view = {
		...artifact,
		contentHash: sha256(JSON.stringify(artifact)),
	} as PostcodeAreaBasisCrosswalkArtifact;
	cached.set(basis, view);
	return view;
};
