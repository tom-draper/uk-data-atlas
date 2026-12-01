import { sha256 } from "@uk-data-atlas/artifacts";
import type { AreaLookup } from "@uk-data-atlas/areas";
import { releaseKey } from "@uk-data-atlas/geography";
import { compareCodeUnits } from "@uk-data-atlas/atlas-db/search";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import {
	validateEndpoint,
	type PostcodeAreaCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import { join } from "node:path";
import { MEASURES } from "../crosswalk-weights/atoms.ts";
import {
	placementInputs,
	readPlacement,
} from "../crosswalk-weights/placements.ts";
import {
	readStoredAtoms,
	weightAtomsDirectory,
} from "../crosswalk-weights/storedAtoms.ts";
import { pairTotals, type Placement } from "../crosswalk-weights/weigh.ts";
import { postcodeDirectoryReleases, postcodeMembership } from "./membership.ts";

type Basis = PostcodeAreaCrosswalkArtifact["weighting"]["basis"];
type Endpoint = PostcodeAreaCrosswalkArtifact["from"];
type Record = PostcodeAreaCrosswalkArtifact["records"][number];

const TARGETS = new Set(["ward", "constituency", "localAuthority"]);
const BASES = ["postcodes", "population"] as const;

export const postcodeTargetReleases = (
	geometrySources: GeometrySourceLookup,
): Endpoint[] =>
	[...geometrySources.keys()].flatMap((key) => {
		const [geography, boundaryRelease] = key.split("/");
		return geography && boundaryRelease && TARGETS.has(geography)
			? [{ geography, boundaryRelease }]
			: [];
	});

export const postcodeOverlapRecords = (
	measures: ReturnType<typeof readStoredAtoms>["measures"],
	from: Placement,
	to: Placement,
	labelsForTarget: (code: string) => string[],
) => {
	const { sources, targets, pairs, width } = pairTotals(measures, from, to);
	const overlaps = new Map<number, Array<[number, Float64Array]>>();
	for (const [key, pair] of pairs) {
		const source = Math.floor(key / width);
		let row = overlaps.get(source);
		if (!row) overlaps.set(source, (row = []));
		row.push([key % width, pair]);
	}
	const sourceCodes = [...from.codes.entries()].sort(([, left], [, right]) =>
		compareCodeUnits(left, right),
	);
	for (const row of overlaps.values())
		row.sort(([left], [right]) =>
			compareCodeUnits(to.codes[left]!, to.codes[right]!),
		);

	return (basis: Basis): Record[] => {
		const measure = MEASURES.indexOf(basis);
		const totalAt = (totals: Float64Array, index: number) =>
			totals[index * MEASURES.length + measure]!;
		return sourceCodes.flatMap(([index, code]) => {
			const matched = (overlaps.get(index) ?? []).filter(
				([, pair]) => pair[measure]! > 0,
			);
			if (matched.length === 0) return [];
			const placed = matched.reduce(
				(sum, [, overlap]) => sum + overlap[measure]!,
				0,
			);
			const total = totalAt(sources, index);
			return [
				{
					source: {
						code,
						labels: [code],
						...(basis === "population"
							? { population: total }
							: {}),
						coverage: Math.min(1, placed / total),
					},
					targets: matched.map(([target, pair]) => {
						const code = to.codes[target]!;
						const overlap = pair[measure]!;
						return {
							code,
							labels: labelsForTarget(code),
							weight: overlap / placed,
							[basis]: overlap,
							sourceShare: Math.min(1, overlap / total),
							targetShare: Math.min(
								1,
								overlap / totalAt(targets, target),
							),
						};
					}),
				},
			];
		});
	};
};

export async function* buildPostcodeCrosswalks(
	root: string,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup,
): AsyncGenerator<PostcodeAreaCrosswalkArtifact> {
	const releases = postcodeDirectoryReleases(root);
	const targets = postcodeTargetReleases(geometrySources);
	if (!releases.length || !targets.length) return;
	const atoms = readStoredAtoms(root);
	const { edition, memberships } = await postcodeMembership(root, atoms);
	const inputs = placementInputs(
		root,
		(geography, release) =>
			geometrySources.get(releaseKey(geography, release))?.inputHash,
	);
	const directory = join(weightAtomsDirectory(root), "placements");
	for (const to of targets) {
		const geometryInput = inputs(to.geography, to.boundaryRelease)!;
		const target = readPlacement(
			[directory],
			to.geography,
			to.boundaryRelease,
			{ atomsKey: atoms.key, geometryInput },
		);
		if (!target)
			throw new Error(
				`Missing current atom placement for ${releaseKey(to.geography, to.boundaryRelease)}: rebuild weight-atoms`,
			);
		const areas = areaLookup.get(
			releaseKey(to.geography, to.boundaryRelease),
		);
		if (!areas)
			throw new Error(
				`Missing areas for ${releaseKey(to.geography, to.boundaryRelease)}`,
			);
		const labels = (code: string) => {
			const area = areas.get(code);
			if (!area)
				throw new Error(
					`Unknown target ${code} in ${releaseKey(to.geography, to.boundaryRelease)}`,
				);
			return [area.name, ...(area.aliases ?? [])];
		};
		for (const {
			geography,
			id: boundaryRelease,
			temporalCoverage,
		} of releases) {
			const from = { geography, boundaryRelease };
			const source = memberships.find(
				(member) => member.geography === geography,
			)!.placement!;
			const recordsFor = postcodeOverlapRecords(
				atoms.measures,
				source,
				target,
				labels,
			);
			for (const basis of BASES) {
				const records = recordsFor(basis);
				if (!records.length) continue;
				const districtOrSector =
					geography === "postcodeDistrict"
						? "postcode-district"
						: "postcode-sector";
				const targetGeography =
					to.geography === "localAuthority"
						? "local-authority"
						: to.geography;
				const id = `${districtOrSector}-${boundaryRelease}-to-${targetGeography}-${to.boundaryRelease}-by-${basis}`;
				const artifact: Omit<
					PostcodeAreaCrosswalkArtifact,
					"contentHash"
				> = {
					schemaVersion: 1,
					id,
					method: "postcode-area-overlap",
					quality: "derived",
					weighting: {
						status: "provided",
						basis,
						normalisation: "per-source",
						postcodeVintage: temporalCoverage!,
					},
					from,
					to,
					provenance: {
						directoryEdition: edition,
						atomsKey: atoms.key,
						inputs: [{ side: "to", ...to, geometryInput }],
					},
					validation: {
						sourceNameConflicts: [],
						endpoints: {
							from: validateEndpoint(
								id,
								"from",
								from,
								new Set(
									records.map(({ source }) => source.code),
								),
								areaLookup,
							),
							to: validateEndpoint(
								id,
								"to",
								to,
								new Set(
									records.flatMap(({ targets }) =>
										targets.map(({ code }) => code),
									),
								),
								areaLookup,
							),
						},
						sourceCount: source.codes.length,
						splitSourceCount: records.filter(
							({ targets }) => targets.length > 1,
						).length,
					},
					records,
				};
				yield {
					...artifact,
					contentHash: sha256(JSON.stringify(artifact)),
				};
			}
		}
	}
}
