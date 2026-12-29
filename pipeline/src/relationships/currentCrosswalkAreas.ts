import type { AreaLookup } from "@uk-data-atlas/areas";
import { sha256 } from "@uk-data-atlas/artifacts";
import { releaseKey } from "@uk-data-atlas/geography";
import type {
	CrosswalkArtifact,
	PropertyCrosswalkArtifact,
} from "./crosswalkCompiler.ts";

type AreasByCode = ReturnType<AreaLookup["get"]>;
type Labelled = { code: string; labels: string[] };

const sameLabels = (left: string[], right: string[]) =>
	left.length === right.length &&
	left.every((label, index) => label === right[index]);

/**
 * Whether an endpoint was checked against as many areas as its release now
 * holds. Which areas a release identifies can decide what a crosswalk
 * publishes, so a different count needs a compile.
 */
const sameAreaCount = (
	endpoint: CrosswalkArtifact["validation"]["endpoints"]["from"],
	areas: AreasByCode,
) =>
	endpoint.status === "verified"
		? endpoint.availableAreaCount === areas?.size
		: areas === undefined;

/**
 * A clean containment carries its publisher's names, which its input hash
 * covers, except where a correction moves a source to another target: those
 * targets are named from the compiled areas.
 */
const correctedTargetsAreCurrent = (
	artifact: PropertyCrosswalkArtifact,
	targets: AreasByCode,
) => {
	const corrected = new Set(
		artifact.provenance.corrections?.map(({ sourceCode }) => sourceCode),
	);
	return artifact.records
		.filter(({ source }) => corrected.has(source.code))
		.flatMap((record) => record.targets)
		.every(({ code, labels }) => {
			const area = targets?.get(code);
			return (
				area !== undefined &&
				sameLabels(
					labels,
					[area.name, ...(area.aliases ?? [])].filter(Boolean).sort(),
				)
			);
		});
};

/**
 * Bring an otherwise reusable artifact up to the compiled areas as they are
 * now. Geometry decides everything in it but the areas' names, so a rename
 * is applied without the expensive compile, giving the artifact a compile
 * would. The artifact itself is returned when it is already current, and
 * nothing when only a compile can bring it up to date.
 */
export const withCurrentAreas = (
	artifact: CrosswalkArtifact,
	areaLookup: AreaLookup,
	pairsHash?: string,
): CrosswalkArtifact | undefined => {
	const areasOf = (side: "from" | "to") =>
		areaLookup.get(
			releaseKey(
				artifact[side].geography,
				artifact[side].boundaryRelease,
			),
		);
	const from = areasOf("from");
	const to = areasOf("to");
	if (
		!sameAreaCount(artifact.validation.endpoints.from, from) ||
		!sameAreaCount(artifact.validation.endpoints.to, to)
	)
		return undefined;
	if (artifact.method === "clean-containment")
		return correctedTargetsAreCurrent(artifact, to) ? artifact : undefined;

	let missing = false;
	let changed = false;
	const named = <T extends Labelled>(area: T, areas: AreasByCode): T => {
		const name = areas?.get(area.code)?.name;
		if (name === undefined) {
			missing = true;
			return area;
		}
		if (sameLabels(area.labels, [name])) return area;
		changed = true;
		return { ...area, labels: [name] };
	};
	const records = artifact.records.map((record) => ({
		...record,
		source: named<Labelled>(record.source, from),
		targets: record.targets.map((target) => named<Labelled>(target, to)),
	}));
	if (missing) return undefined;
	// A population overlap names the area overlap it reweights by hash, which
	// a rename there changes too.
	const repinned =
		artifact.method === "population-overlap" &&
		pairsHash !== undefined &&
		artifact.provenance.pairs.contentHash !== pairsHash;
	if (!changed && !repinned) return artifact;
	const { contentHash: _previous, ...content } = artifact;
	// Spreading keeps each key's place, so the hash is the one a compile gives.
	const current = {
		...content,
		...(repinned
			? {
					provenance: {
						...artifact.provenance,
						pairs: {
							...artifact.provenance.pairs,
							contentHash: pairsHash,
						},
					},
				}
			: {}),
		records,
	};
	return {
		...current,
		contentHash: sha256(JSON.stringify(current)),
	} as CrosswalkArtifact;
};
