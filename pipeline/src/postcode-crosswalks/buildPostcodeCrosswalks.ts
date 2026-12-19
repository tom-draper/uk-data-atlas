import { sha256 } from "@uk-data-atlas/artifacts";
import type { AreaLookup } from "@uk-data-atlas/areas";
import { releaseKey } from "@uk-data-atlas/geography";
import { compareCodeUnits } from "@uk-data-atlas/atlas-db/search";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import {
	POSTCODE_AREA_BASES,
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

type Endpoint = PostcodeAreaCrosswalkArtifact["from"];
type Record = PostcodeAreaCrosswalkArtifact["records"][number];

const TARGETS = new Set(["ward", "constituency", "localAuthority"]);
const BASES = POSTCODE_AREA_BASES;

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

	const basisMeasures = BASES.map((basis) => MEASURES.indexOf(basis));
	const population = MEASURES.indexOf("population");
	const sourceTotal = (index: number, measure: number) =>
		sources[index * MEASURES.length + measure]!;
	const targetTotal = (index: number, measure: number) =>
		targets[index * MEASURES.length + measure]!;
	return sourceCodes.flatMap(([index, code]): Record[] => {
		const row = (overlaps.get(index) ?? []).filter(([, pair]) =>
			basisMeasures.some((measure) => pair[measure]! > 0),
		);
		if (row.length === 0) return [];
		const placed = basisMeasures.map((measure) =>
			row.reduce((sum, [, pair]) => sum + pair[measure]!, 0),
		);
		return [
			{
				source: {
					code,
					labels: [code],
					population: sourceTotal(index, population),
				},
				targets: row.map(([target, pair]) => {
					const code = to.codes[target]!;
					const bases: Record["targets"][number]["bases"] = {};
					BASES.forEach((basis, at) => {
						const measure = basisMeasures[at]!;
						const overlap = pair[measure]!;
						if (overlap <= 0) return;
						bases[basis] = {
							weight: overlap / placed[at]!,
							overlap,
							sourceShare: Math.min(
								1,
								overlap / sourceTotal(index, measure),
							),
							targetShare: Math.min(
								1,
								overlap / targetTotal(target, measure),
							),
						};
					});
					return { code, labels: labelsForTarget(code), bases };
				}),
			},
		];
	});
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
			const records = postcodeOverlapRecords(
				atoms.measures,
				source,
				target,
				labels,
			);
			if (records.length) {
				const districtOrSector =
					geography === "postcodeDistrict"
						? "postcode-district"
						: "postcode-sector";
				const targetGeography =
					to.geography === "localAuthority"
						? "local-authority"
						: to.geography;
				const id = `${districtOrSector}-${boundaryRelease}-to-${targetGeography}-${to.boundaryRelease}`;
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
						bases: [...BASES],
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
