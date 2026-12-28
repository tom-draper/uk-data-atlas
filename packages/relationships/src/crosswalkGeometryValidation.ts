import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	AreaGeometryCache,
	geometrySubstitution,
	reversedGridOffset,
	type GeoJsonGeometry,
	type GeometrySourceLookup,
} from "@uk-data-atlas/geometry";
import {
	boundaryDistanceFinder,
	boxContainment,
	geometryBounds,
	pointContainment,
	releaseKey,
	ringsOf,
} from "@uk-data-atlas/geography";
import type { CrosswalkArea } from "./crosswalkTypes.ts";
import { sha256 } from "@uk-data-atlas/artifacts";

import type {
	GeometryContainmentValidation,
	GeometryContainmentInputs,
} from "@uk-data-atlas/geography";
export type {
	GeometryContainmentValidation,
	GeometryContainmentInputs,
} from "@uk-data-atlas/geography";
export const geometryContainmentInputs = (
	repositoryRoot: string,
	geometrySources: GeometrySourceLookup,
	from: { geography: string; boundaryRelease: string },
	to: { geography: string; boundaryRelease: string },
): GeometryContainmentInputs =>
	(["from", "to"] as const).map((side) => {
		const endpoint = side === "from" ? from : to;
		const source = geometrySources.get(
			releaseKey(endpoint.geography, endpoint.boundaryRelease),
		)!;
		return {
			side,
			geography: endpoint.geography,
			boundaryRelease: endpoint.boundaryRelease,
			input: source.input,
			inputHash: source.inputHash ?? null,
			crs: source.crs,
			codeProperty: source.codeProperty,
			corrections: (source.corrections ?? []).map((id) => ({
				id,
				contentHash: sha256(
					readFileSync(
						join(
							/* turbopackIgnore: true */ repositoryRoot,
							"data/source",
							"boundaries",
							`${id}.json`,
						),
					),
				),
			})),
			...(source.reversedOffsets?.length
				? {
						reversedOffsets: source.reversedOffsets.map((id) => ({
							id,
							contentHash: sha256(
								readFileSync(
									join(
										/* turbopackIgnore: true */ repositoryRoot,
										"data/source",
										"boundaries",
										`${reversedGridOffset(id).offset}.json`,
									),
								),
							),
						})),
					}
				: {}),
			...(source.substitutions?.length
				? {
						substitutions: source.substitutions.map((id) => {
							const { donor } = geometrySubstitution(id);
							return {
								id,
								donorInputHash:
									geometrySources.get(
										releaseKey(
											donor.geography,
											donor.boundaryRelease,
										),
									)?.inputHash ?? null,
							};
						}),
					}
				: {}),
		};
	});

/**
 * How far outside its declared parent a child's vertex may lie. Generalised
 * boundaries are simplified separately for each geography, so a shared edge
 * does not coincide exactly: an exact test fails on noise of a metre or two.
 * Match the 100 m sliver width used by the other geometry-derived crosswalks.
 */
export const CONTAINMENT_TOLERANCE_M = 100;

/**
 * Independently check a publisher's clean-containment lookup against the two
 * released geometries. This is a validation gate, never a way to infer a new
 * relationship: missing geometry remains an explicit unavailable result.
 */
export const validateGeometryContainment = (
	repositoryRoot: string,
	geometrySources: GeometrySourceLookup | undefined,
	{
		crosswalkId,
		from,
		to,
		records,
	}: {
		crosswalkId: string;
		from: { geography: string; boundaryRelease: string };
		to: { geography: string; boundaryRelease: string };
		records: Array<{ source: CrosswalkArea; targets: CrosswalkArea[] }>;
	},
	geometryCache?: AreaGeometryCache,
): GeometryContainmentValidation => {
	if (!geometrySources) {
		return {
			status: "not-available",
			reason: "No geometry source registry was supplied to the crosswalk compiler.",
		};
	}
	for (const endpoint of [from, to]) {
		if (
			!geometrySources.has(
				releaseKey(endpoint.geography, endpoint.boundaryRelease),
			)
		) {
			return {
				status: "not-available",
				reason: `No geometry source is available for ${endpoint.geography}/${endpoint.boundaryRelease}.`,
			};
		}
	}
	const cache =
		geometryCache ??
		new AreaGeometryCache(repositoryRoot, geometrySources, 2);
	const prepared = new WeakMap<
		GeoJsonGeometry,
		{
			contains: ReturnType<typeof pointContainment>;
			containsBox?: ReturnType<typeof boxContainment>;
			distance?: ReturnType<typeof boundaryDistanceFinder>;
		}
	>();
	let testedVertexCount = 0;
	let boundaryVertexCount = 0;
	let toleratedVertexCount = 0;
	let widestOutsideM = 0;
	const outsideToleranceAreas = new Map<
		string,
		{ code: string; parent: string; outsideM: number }
	>();
	for (const record of records) {
		if (record.targets.length !== 1) {
			throw new Error(
				`${crosswalkId}: clean containment requires one target for ${record.source.code}, found ${record.targets.length}.`,
			);
		}
		const target = record.targets[0]!;
		const child = cache.get(
			from.geography,
			from.boundaryRelease,
			record.source.code,
		);
		const parent = cache.get(to.geography, to.boundaryRelease, target.code);
		if (!child || !parent) {
			throw new Error(
				`${crosswalkId}: geometry is missing for ${!child ? `${from.geography}/${from.boundaryRelease}/${record.source.code}` : `${to.geography}/${to.boundaryRelease}/${target.code}`}.`,
			);
		}
		let parentIndex = prepared.get(parent);
		if (!parentIndex) {
			parentIndex = { contains: pointContainment(parent, "fitted") };
			prepared.set(parent, parentIndex);
		}
		const rings = ringsOf(child);
		const vertices = rings.reduce((count, ring) => count + ring.length, 0);
		// One envelope check is cheaper for a detailed child wholly inside its parent.
		const bounds = vertices >= 24 ? geometryBounds(child) : undefined;
		if (
			bounds &&
			(parentIndex.containsBox ??= boxContainment(parent))(bounds) ===
				"interior"
		) {
			testedVertexCount += vertices;
			continue;
		}
		for (const ring of rings) {
			for (const vertex of ring) {
				testedVertexCount += 1;
				const containment = parentIndex.contains(vertex);
				if (containment === "outside") {
					const distance = (parentIndex.distance ??=
						boundaryDistanceFinder(parent));
					const outsideM = distance(vertex);
					widestOutsideM = Math.max(widestOutsideM, outsideM);
					if (outsideM <= CONTAINMENT_TOLERANCE_M) {
						toleratedVertexCount += 1;
					} else {
						const key = `${record.source.code}/${target.code}`;
						const previous = outsideToleranceAreas.get(key);
						outsideToleranceAreas.set(key, {
							code: record.source.code,
							parent: target.code,
							outsideM: Math.max(
								previous?.outsideM ?? 0,
								outsideM,
							),
						});
					}
				}
				if (containment === "boundary") boundaryVertexCount += 1;
			}
		}
	}
	return {
		status: "checked",
		sourceAreaCount: records.length,
		testedVertexCount,
		boundaryVertexCount,
		toleranceM: CONTAINMENT_TOLERANCE_M,
		toleratedVertexCount,
		outsideToleranceAreas: [...outsideToleranceAreas.values()].sort(
			(left, right) => left.code.localeCompare(right.code),
		),
		geometryInputs: geometryContainmentInputs(
			repositoryRoot,
			geometrySources,
			from,
			to,
		),
		widestOutsideM: Math.round(widestOutsideM * 10) / 10,
	};
};
