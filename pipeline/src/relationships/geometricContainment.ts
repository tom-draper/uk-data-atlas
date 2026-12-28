import { CrosswalkSpatialIndex } from "@uk-data-atlas/geography";
import { sha256 } from "@uk-data-atlas/artifacts";
import { CLIPPING_VERSION } from "@uk-data-atlas/clipping";
import type { MultiPolygon } from "@uk-data-atlas/geography";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import { releaseKey } from "@uk-data-atlas/geography";
import type { AreaLookup } from "@uk-data-atlas/areas";
import {
	type AreaGeometry,
	areaMultiPolygon,
	areaBoundsIntersect as boundsIntersect,
	boxContainment,
} from "@uk-data-atlas/geography";
import { labelsFor, round } from "../geographies/areaOverlap.ts";
import { ENCLOSED_HOLES_VERSION } from "@uk-data-atlas/geography";
import { readGeometries } from "@uk-data-atlas/areas";
import {
	multiPolygonAreaM2,
	polygonWidthM,
} from "@uk-data-atlas/geometry/tiles";
import {
	type BoundedClip,
	BoundedClipper,
	BOUNDED_CLIPPING_VERSION,
	type ClipTask,
	clipStep,
} from "@uk-data-atlas/geometry";
import { clipThreads } from "./clipThreads.ts";
import type {
	BestFitCrosswalkAdapter,
	GeometricContainmentCrosswalkAdapter,
} from "@uk-data-atlas/relationships";
import type { GeographyKind } from "@uk-data-atlas/geography";
import type {
	BestFitCrosswalkArtifact,
	GeometricContainmentCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import { validateEndpoint } from "@uk-data-atlas/relationships";

// About a millimetre, then about ten centimetres, for retries when
// polygon-clipping's sweep line fails; both far below any sliver width.
const RETRY_PRECISIONS = [1e8, 1e6];

// A pair clips in well under a second; one that runs this long has hit
// polygon-clipping's non-terminating case. Each one costs the full wait
// before its retry.
const CLIP_TIMEOUT_MS = 10_000;

export type ContainedArea = {
	code: string;
	/** The parent holding most of it, and the share of its area there. */
	parent?: string;
	share: number;
	/**
	 * How far the child reaches beyond that parent, as the width of the widest
	 * piece left outside it: noise where borders were generalised apart, or a
	 * child that genuinely straddles.
	 */
	outsideWidthM: number;
	relation: "within" | "indeterminate" | "straddles" | "unmeasured";
	reason?: string;
};

export type ContainmentMeasurement = {
	childCount: number;
	parentCount: number;
	areas: ContainedArea[];
	/** Set when the measurement stopped early, so `areas` is partial. */
	abandoned?: { after: number; reason: string };
};

export type BestFitMeasurements = {
	placements: Map<string, { geometryHash: string; area: ContainedArea }>;
	normalizedAreas: Map<string, number>;
};

const MAX_REMEMBERED_AREAS = 100_000;

const rememberArea = <Value>(
	cache: Map<string, Value>,
	key: string,
	value: Value,
) => {
	if (!cache.has(key) && cache.size === MAX_REMEMBERED_AREAS)
		cache.delete(cache.keys().next().value!);
	cache.set(key, value);
};

/**
 * Judge each child of one release against the parents of another.
 *
 * A child belongs to the parent holding most of it, and the claim is tested
 * by what is left outside: independently generalised borders leave strips a
 * few metres wide, while a child that genuinely straddles leaves a piece
 * hundreds of metres wide. That is the rule the area-overlap crosswalks use
 * for slivers, and it holds whatever the child's size, which a share of area
 * does not: the same strip is a larger share of a data zone than of a county.
 */
export const measureContainment = (
	repositoryRoot: string,
	crosswalkId: string,
	from: { geography: GeographyKind; boundaryRelease: string },
	to: { geography: GeographyKind; boundaryRelease: string },
	geometrySources: GeometrySourceLookup,
	sliverWidthM: number,
	/**
	 * Give up once this many children are not within one parent. A search for
	 * hierarchies that geometry might establish passes a small number, because
	 * a pair that is not a containment shows it immediately.
	 */
	abandonAfter = Infinity,
	/** Reuse releases already read, when many pairs share a side. */
	cache?: Map<string, ReturnType<typeof readGeometries>>,
	readGeometry: typeof readGeometries = readGeometries,
	measurements?: BestFitMeasurements,
): ContainmentMeasurement => {
	const release = (endpoint: {
		geography: GeographyKind;
		boundaryRelease: string;
	}) => {
		const key = releaseKey(endpoint.geography, endpoint.boundaryRelease);
		const held = cache?.get(key);
		if (held) return held;
		const read = readGeometry(
			repositoryRoot,
			crosswalkId,
			endpoint,
			geometrySources,
		);
		cache?.set(key, read);
		return read;
	};
	const children = release(from);
	const parents = release(to);
	const parentIndex = new CrosswalkSpatialIndex(
		[...parents.geometries].map((value) => ({
			value,
			bounds: value[1].bounds,
		})),
	);
	const clipper = new BoundedClipper(CLIP_TIMEOUT_MS, clipThreads());
	const classify = new Map<string, ReturnType<typeof boxContainment>>();
	const parentKey = `${releaseKey(to.geography, to.boundaryRelease)}/${sliverWidthM}`;
	const areas: ContainedArea[] = [];
	let abandoned: ContainmentMeasurement["abandoned"];
	let refused = 0;
	try {
		for (const code of [...parents.geometries.keys()].sort())
			clipper.register(
				`parent/${code}`,
				areaMultiPolygon(parents.geometries.get(code)!),
			);
		// Each child is one task; its result is a measured area, and
		// whether to remember it for the next release with the same child.
		type Measured = {
			area: ContainedArea;
			remember?: string;
			remembered?: boolean;
		};
		function* measureChild(
			code: string,
			child: AreaGeometry,
		): ClipTask<Measured> {
			const geometry = areaMultiPolygon(child);
			// Successive ward releases often carry the exact same geometry
			// for an area. Its best fit against the same parents is identical.
			const key = `${parentKey}/${code}`;
			const geometryHash = measurements
				? sha256(JSON.stringify(geometry))
				: undefined;
			const previous = measurements?.placements.get(key);
			if (previous && previous.geometryHash === geometryHash)
				return { area: previous.area, remembered: true };
			let normalizedArea =
				geometryHash === undefined
					? undefined
					: measurements?.normalizedAreas.get(geometryHash);
			let triedNormalization = false;
			const containment = (parent: string) => {
				let contain = classify.get(parent);
				if (!contain) {
					contain = boxContainment({
						type: "MultiPolygon",
						coordinates: areaMultiPolygon(
							parents.geometries.get(parent)!,
						),
					});
					classify.set(parent, contain);
				}
				return contain(child.bounds);
			};
			function* clip(
				operation: "intersection" | "difference",
				parent: string,
			): ClipTask<BoundedClip> {
				let result = yield* clipStep(
					operation,
					geometry,
					`parent/${parent}`,
					child.bounds,
				);
				for (const precision of RETRY_PRECISIONS) {
					if (result.status === "clipped") break;
					result = yield* clipStep(
						operation,
						areaMultiPolygon(child, precision),
						`parent/${parent}`,
					);
				}
				return result;
			}
			let best:
				| { code: string; areaM2: number; fullyInside: boolean }
				| undefined;
			for (const [parentCode, parent] of parentIndex.query(
				child.bounds,
			)) {
				if (!boundsIntersect(child.bounds, parent.bounds)) continue;
				const relation = containment(parentCode);
				if (relation === "outside") continue;
				// A child entirely inside the parent still needs the clipper to
				// normalize its rings. The union normalizes them on their own.
				if (
					relation === "interior" &&
					normalizedArea === undefined &&
					!triedNormalization
				) {
					triedNormalization = true;
					const normalized = yield* clipStep("union", geometry, []);
					if (normalized.status === "clipped") {
						normalizedArea = multiPolygonAreaM2(
							normalized.geometry,
						);
						if (measurements && geometryHash !== undefined)
							rememberArea(
								measurements.normalizedAreas,
								geometryHash,
								normalizedArea,
							);
					}
				}
				const interiorArea =
					relation === "interior" ? normalizedArea : undefined;
				const fullyInside = interiorArea !== undefined;
				let areaM2 = interiorArea;
				if (areaM2 === undefined) {
					const overlap = yield* clip("intersection", parentCode);
					if (overlap.status !== "clipped")
						return {
							area: {
								code,
								share: 0,
								outsideWidthM: 0,
								relation: "unmeasured",
								reason: overlap.reason,
							},
						};
					areaM2 = multiPolygonAreaM2(overlap.geometry);
				}
				if (!best || areaM2 > best.areaM2)
					best = {
						code: parentCode,
						areaM2,
						fullyInside,
					};
			}
			if (!best || best.areaM2 <= 0)
				return {
					area: {
						code,
						share: 0,
						outsideWidthM: Infinity,
						relation: "straddles",
						reason: "No parent holds any of it.",
					},
				};
			// The child's entire envelope is inside, so no polygon can remain
			// outside. Fall back to difference when normalization failed.
			const outside = best.fullyInside
				? { status: "clipped" as const, geometry: [] }
				: yield* clip("difference", best.code);
			if (outside.status !== "clipped")
				return {
					area: {
						code,
						parent: best.code,
						share: round(
							Math.min(1, best.areaM2 / child.areaM2),
							6,
						),
						outsideWidthM: 0,
						relation: "unmeasured",
						reason: outside.reason,
					},
				};
			const outsideWidthM = round(
				Math.max(0, ...outside.geometry.map(polygonWidthM)),
				1,
			);
			return {
				area: {
					code,
					parent: best.code,
					share: round(Math.min(1, best.areaM2 / child.areaM2), 6),
					outsideWidthM,
					relation:
						outsideWidthM < sliverWidthM / 2
							? "within"
							: outsideWidthM < sliverWidthM * 2
								? "indeterminate"
								: "straddles",
				},
				remember: geometryHash,
			};
		}
		// Children are handed out lazily, so none is started once the
		// measurement has been abandoned.
		const sorted = [...children.geometries].sort(([left], [right]) =>
			left.localeCompare(right),
		);
		function* tasks() {
			for (const [code, child] of sorted) {
				if (abandoned) return;
				yield measureChild(code, child);
			}
		}
		clipper.run(tasks(), ({ area, remember, remembered }) => {
			// Children still in flight when it was abandoned are dropped.
			if (abandoned) return;
			areas.push(area);
			if (remembered) return;
			if (area.relation === "unmeasured" && !area.parent) {
				refused += 1;
				return;
			}
			if (measurements && remember) {
				const key = `${parentKey}/${area.code}`;
				rememberArea(measurements.placements, key, {
					geometryHash: remember,
					area,
				});
			}
			if (
				area.relation !== "within" &&
				area.relation !== "unmeasured" &&
				++refused >= abandonAfter
			)
				abandoned = {
					after: areas.length,
					reason: `${refused} areas are not within one ${to.geography} of ${to.boundaryRelease}.`,
				};
		});
	} finally {
		clipper.close();
	}
	return {
		childCount: children.geometries.size,
		parentCount: parents.geometries.size,
		areas,
		...(abandoned ? { abandoned } : {}),
	};
};

/**
 * Publish a hierarchy no publisher lookup covers, where geometry establishes
 * it. Every child must sit within one parent: a release with a child that
 * straddles, or that the clipper cannot measure, is not a containment and the
 * build refuses it rather than publishing a membership that is not one.
 */
export const compileGeometricContainmentCrosswalk = (
	repositoryRoot: string,
	adapter: GeometricContainmentCrosswalkAdapter,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup | undefined,
	readGeometry: typeof readGeometries = readGeometries,
): GeometricContainmentCrosswalkArtifact => {
	const cache = new Map<string, ReturnType<typeof readGeometries>>();
	const measured = measureContainment(
		repositoryRoot,
		adapter.id,
		adapter.from,
		adapter.to,
		geometrySources,
		adapter.sliverWidthM,
		Infinity,
		cache,
		readGeometry,
	);
	const refused = measured.areas.filter((area) => area.relation !== "within");
	if (refused.length > 0)
		throw new Error(
			`${adapter.id}: ${refused.length} of ${measured.childCount} areas do not sit within one ${adapter.to.geography}: ${refused
				.slice(0, 10)
				.map(
					(area) =>
						`${area.code} (${area.relation}${area.parent ? `, ${area.outsideWidthM} m outside ${area.parent}` : ""})`,
				)
				.join(", ")}`,
		);
	const records = measured.areas.map((area) => ({
		source: {
			code: area.code,
			labels: labelsFor(adapter.id, areaLookup, adapter.from, area.code),
		},
		targets: [
			{
				code: area.parent!,
				labels: labelsFor(
					adapter.id,
					areaLookup,
					adapter.to,
					area.parent!,
				),
				containedShare: area.share,
				outsideWidthM: area.outsideWidthM,
			},
		],
	}));
	const sources = cache.get(
		releaseKey(adapter.from.geography, adapter.from.boundaryRelease),
	)!;
	const targets = cache.get(
		releaseKey(adapter.to.geography, adapter.to.boundaryRelease),
	)!;
	const artifactWithoutHash = {
		schemaVersion: 1 as const,
		id: adapter.id,
		method: adapter.method,
		quality: adapter.quality,
		relationshipPurpose: adapter.relationshipPurpose,
		weighting: adapter.weighting,
		from: {
			geography: adapter.from.geography,
			boundaryRelease: adapter.from.boundaryRelease,
		},
		to: {
			geography: adapter.to.geography,
			boundaryRelease: adapter.to.boundaryRelease,
		},
		provenance: {
			inputs: [
				{ side: "from" as const, ...sources.provenance },
				{ side: "to" as const, ...targets.provenance },
			],
			areaProjection: "EPSG:6933" as const,
			clipping: `polygon-clipping@${CLIPPING_VERSION}`,
			geometryRepair: ENCLOSED_HOLES_VERSION,
			boundedClipping: BOUNDED_CLIPPING_VERSION,
		},
		validation: {
			sourceNameConflicts: [],
			endpoints: {
				from: validateEndpoint(
					adapter.id,
					"from",
					adapter.from,
					new Set(records.map((record) => record.source.code)),
					areaLookup,
				),
				to: validateEndpoint(
					adapter.id,
					"to",
					adapter.to,
					new Set(records.map((record) => record.targets[0]!.code)),
					areaLookup,
				),
			},
			containment: {
				sliverWidthM: adapter.sliverWidthM,
				childCount: measured.childCount,
				parentCount: measured.parentCount,
				/** Parents that hold no child of this release. */
				childlessParentCount:
					measured.parentCount -
					new Set(records.map((record) => record.targets[0]!.code))
						.size,
				minimumContainedShare: round(
					Math.min(...measured.areas.map((area) => area.share)),
					6,
				),
				widestOutsideM: Math.max(
					...measured.areas.map((area) => area.outsideWidthM),
				),
			},
		},
		records,
	};
	return {
		...artifactWithoutHash,
		contentHash: sha256(JSON.stringify(artifactWithoutHash)),
	};
};

/**
 * Publish the parent of another geography holding most of each child, where
 * the two do not nest: wards and the constituencies they mostly lie in. Each
 * child keeps the relation containment would give it, so a reader can tell a
 * ward within its constituency from one placed there by most of its area. A
 * child the clipper cannot measure, or that no parent touches, has no best
 * fit, and the build refuses the release rather than leave it out.
 */
export const compileBestFitCrosswalk = (
	repositoryRoot: string,
	adapter: BestFitCrosswalkAdapter,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup | undefined,
	readGeometry: typeof readGeometries = readGeometries,
	measurements?: BestFitMeasurements,
): BestFitCrosswalkArtifact => {
	const cache = new Map<string, ReturnType<typeof readGeometries>>();
	const measured = measureContainment(
		repositoryRoot,
		adapter.id,
		adapter.from,
		adapter.to,
		geometrySources,
		adapter.sliverWidthM,
		Infinity,
		cache,
		readGeometry,
		measurements,
	);
	const unplaced = measured.areas.filter(
		(area) => area.relation === "unmeasured" || area.parent === undefined,
	);
	if (unplaced.length > 0)
		throw new Error(
			`${adapter.id}: ${unplaced.length} of ${measured.childCount} areas have no best-fit ${adapter.to.geography}: ${unplaced
				.slice(0, 10)
				.map((area) => `${area.code} (${area.reason ?? area.relation})`)
				.join(", ")}`,
		);
	const placed = measured.areas as Array<
		ContainedArea & {
			parent: string;
			relation: "within" | "indeterminate" | "straddles";
		}
	>;
	const records = placed.map((area) => ({
		source: {
			code: area.code,
			labels: labelsFor(adapter.id, areaLookup, adapter.from, area.code),
		},
		targets: [
			{
				code: area.parent,
				labels: labelsFor(
					adapter.id,
					areaLookup,
					adapter.to,
					area.parent,
				),
				containedShare: area.share,
				outsideWidthM: area.outsideWidthM,
				relation: area.relation,
			},
		],
	}));
	const release = (endpoint: BestFitCrosswalkAdapter["from"]) =>
		cache.get(releaseKey(endpoint.geography, endpoint.boundaryRelease))!;
	const count = (relation: ContainedArea["relation"]) =>
		placed.filter((area) => area.relation === relation).length;
	const artifactWithoutHash = {
		schemaVersion: 1 as const,
		id: adapter.id,
		method: adapter.method,
		quality: adapter.quality,
		weighting: adapter.weighting,
		from: {
			geography: adapter.from.geography,
			boundaryRelease: adapter.from.boundaryRelease,
		},
		to: {
			geography: adapter.to.geography,
			boundaryRelease: adapter.to.boundaryRelease,
		},
		provenance: {
			inputs: [
				{ side: "from" as const, ...release(adapter.from).provenance },
				{ side: "to" as const, ...release(adapter.to).provenance },
			],
			areaProjection: "EPSG:6933" as const,
			clipping: `polygon-clipping@${CLIPPING_VERSION}`,
			geometryRepair: ENCLOSED_HOLES_VERSION,
			boundedClipping: BOUNDED_CLIPPING_VERSION,
		},
		validation: {
			sourceNameConflicts: [],
			endpoints: {
				from: validateEndpoint(
					adapter.id,
					"from",
					adapter.from,
					new Set(records.map((record) => record.source.code)),
					areaLookup,
				),
				to: validateEndpoint(
					adapter.id,
					"to",
					adapter.to,
					new Set(records.map((record) => record.targets[0]!.code)),
					areaLookup,
				),
			},
			bestFit: {
				sliverWidthM: adapter.sliverWidthM,
				childCount: measured.childCount,
				parentCount: measured.parentCount,
				withinCount: count("within"),
				indeterminateCount: count("indeterminate"),
				straddlingCount: count("straddles"),
				minimumContainedShare: round(
					Math.min(...placed.map((area) => area.share)),
					6,
				),
			},
		},
		records,
	};
	return {
		...artifactWithoutHash,
		contentHash: sha256(JSON.stringify(artifactWithoutHash)),
	};
};
