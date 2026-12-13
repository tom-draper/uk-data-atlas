import { CrosswalkSpatialIndex } from "@uk-data-atlas/geography";
import { sha256 } from "@uk-data-atlas/artifacts";
import polygonClipping from "polygon-clipping";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import {
	areaBoundsIntersect as boundsIntersect,
	candidatePieces,
	roundedMultiPolygon,
	type AreaGeometry,
} from "@uk-data-atlas/geography";
import type { AreaLookup } from "@uk-data-atlas/areas";
import type { AreaOverlapCrosswalkAdapter } from "@uk-data-atlas/relationships";
import type {
	AreaOverlapCrosswalkArtifact,
	AreaOverlapTarget,
} from "@uk-data-atlas/relationships";
import { validateEndpoint } from "@uk-data-atlas/relationships";
import {
	multiPolygonAreaM2,
	polygonWidthM,
} from "@uk-data-atlas/geometry/tiles";
import { releaseKey } from "@uk-data-atlas/geography";
import {
	ENCLOSED_HOLES_VERSION,
	CLIPPING_VERSION,
	intersectWithin,
} from "@uk-data-atlas/geography";
import { readGeometries } from "@uk-data-atlas/areas";

export const round = (value: number, places: number) =>
	Math.round(value * 10 ** places) / 10 ** places;

// About a millimetre. Rounding only feeds a retry, when polygon-clipping's
// sweep line fails on near-coincident edges.
const RETRY_PRECISION = 1e8;

type Piece = Parameters<typeof intersectWithin>[0];

const roundedPiece = (piece: Piece): Piece => ({
	...piece,
	geometry: roundedMultiPolygon([piece.geometry], RETRY_PRECISION)[0]!,
});

/** Two pieces' intersection, retried at a millimetre's precision on failure. */
const intersectRetried = (source: Piece, target: Piece) => {
	try {
		return intersectWithin(source, target);
	} catch {
		return intersectWithin(roundedPiece(source), roundedPiece(target));
	}
};

export const labelsFor = (
	crosswalkId: string,
	areaLookup: AreaLookup | undefined,
	endpoint: { geography: string; boundaryRelease: string },
	code: string,
) => {
	const identity = releaseKey(endpoint.geography, endpoint.boundaryRelease);
	const area = areaLookup?.get(identity)?.get(code);
	if (!area) {
		throw new Error(
			`${crosswalkId}: ${code} has geometry but no compiled identity in ${identity}.`,
		);
	}
	return [area.name];
};

const formatCodes = (entries: Array<[string, number]>) =>
	entries
		.slice(0, 10)
		.map(([code, value]) => `${code} (${value.toFixed(4)})`)
		.join(", ");

export const compileAreaOverlapCrosswalk = (
	repositoryRoot: string,
	adapter: AreaOverlapCrosswalkAdapter,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup | undefined,
	readGeometry: typeof readGeometries = readGeometries,
): AreaOverlapCrosswalkArtifact => {
	const minimumTargetCoverage =
		adapter.minimumTargetCoverage ?? adapter.minimumCoverage;
	const excludedPairs = adapter.excludedPairs ?? {};
	const declaredExcludedPairs = new Set(
		Object.entries(excludedPairs).flatMap(([sourceCode, targets]) =>
			Object.keys(targets).map(
				(targetCode) => `${sourceCode}|${targetCode}`,
			),
		),
	);
	const appliedExcludedPairs = new Set<string>();
	const includedPairs = adapter.includedPairs ?? {};
	const declaredIncludedPairs = new Set(
		Object.entries(includedPairs).flatMap(([sourceCode, targets]) =>
			Object.keys(targets).map(
				(targetCode) => `${sourceCode}|${targetCode}`,
			),
		),
	);
	const bothDeclared = [...declaredIncludedPairs].filter((pair) =>
		declaredExcludedPairs.has(pair),
	);
	if (bothDeclared.length > 0)
		throw new Error(
			`${adapter.id}: pairs are both excluded and included: ${bothDeclared.slice(0, 10).join(", ")}`,
		);
	const appliedIncludedPairs = new Set<string>();
	const misplacedIncludedPairs: string[] = [];
	let indeterminateOverlapPairCount = 0;
	// Pairs too near the sliver rule to call, named when the compile refuses.
	const undecidedPairs: string[] = [];
	let sourceCodePattern: RegExp | undefined;
	if (adapter.sourceCodePattern) {
		try {
			sourceCodePattern = new RegExp(adapter.sourceCodePattern);
		} catch {
			throw new Error(
				`${adapter.id}: sourceCodePattern is not a valid regular expression`,
			);
		}
	}
	const sources = readGeometry(
		repositoryRoot,
		adapter.id,
		adapter.from,
		geometrySources,
		sourceCodePattern,
	);
	const targets = readGeometry(
		repositoryRoot,
		adapter.id,
		adapter.to,
		geometrySources,
	);

	const targetIndex = new CrosswalkSpatialIndex(
		[...targets.geometries].map((value) => ({
			value,
			bounds: value[1].bounds,
		})),
	);
	for (const [sourceCode, excluded] of Object.entries(excludedPairs))
		if (sources.geometries.has(sourceCode))
			for (const targetCode of Object.keys(excluded))
				if (targets.geometries.has(targetCode))
					appliedExcludedPairs.add(`${sourceCode}|${targetCode}`);

	let candidatePairCount = 0;
	let intersectingPairCount = 0;
	let sliverPairCount = 0;
	let widestSliverWidthM: number | null = null;
	let narrowestOverlapWidthM = Infinity;
	const overlapsBySource = new Map<
		string,
		Array<{ code: string; overlapAreaM2: number }>
	>();
	const coveredAreaByTarget = new Map<string, number>();

	for (const [sourceCode, source] of sources.geometries) {
		const overlaps: Array<{ code: string; overlapAreaM2: number }> = [];
		for (const [targetCode, target] of targetIndex.query(source.bounds)) {
			const excluded = excludedPairs[sourceCode]?.[targetCode];
			if (excluded !== undefined) {
				appliedExcludedPairs.add(`${sourceCode}|${targetCode}`);
				continue;
			}
			if (!boundsIntersect(source.bounds, target.bounds)) continue;
			candidatePairCount += 1;
			const intersectionPieces = source.pieces.flatMap((sourcePiece) =>
				candidatePieces(target, sourcePiece).flatMap((targetPiece) =>
					boundsIntersect(sourcePiece.bounds, targetPiece.bounds)
						? intersectRetried(sourcePiece, targetPiece)
						: [],
				),
			);
			// Source or target releases can split one logical area across
			// adjacent features. Re-union the small, local intersections so the
			// sliver check still evaluates the complete source/target overlap.
			const intersection =
				intersectionPieces.length > 1
					? polygonClipping.union(
							intersectionPieces[0]!,
							...intersectionPieces.slice(1),
						)
					: intersectionPieces;
			const overlapAreaM2 = multiPolygonAreaM2(intersection);
			if (overlapAreaM2 <= 0) continue;
			intersectingPairCount += 1;
			// Classify the pair by its widest piece: a real overlap may also
			// contain narrow fragments, such as islands, that belong to it.
			const widthM = Math.max(...intersection.map(polygonWidthM));
			if (includedPairs[sourceCode]?.[targetCode] !== undefined) {
				// A reviewed overlap is kept, and kept out of the threshold's
				// evidence, only while it lies where the rule cannot decide.
				const pair = `${sourceCode}|${targetCode}`;
				appliedIncludedPairs.add(pair);
				if (
					widthM < adapter.sliverWidthM / 2 ||
					widthM >= adapter.sliverWidthM * 2
				)
					misplacedIncludedPairs.push(
						`${pair} (${widthM.toFixed(1)} m)`,
					);
				overlaps.push({ code: targetCode, overlapAreaM2 });
				coveredAreaByTarget.set(
					targetCode,
					(coveredAreaByTarget.get(targetCode) ?? 0) + overlapAreaM2,
				);
				continue;
			}
			const indeterminate =
				widthM >= adapter.sliverWidthM / 2 &&
				widthM < adapter.sliverWidthM * 2;
			if (indeterminate && adapter.indeterminatePairs) {
				// The adapter has decided the whole band at once, so these
				// pairs, like reviewed ones, are kept out of the evidence.
				indeterminateOverlapPairCount += 1;
				overlaps.push({ code: targetCode, overlapAreaM2 });
				coveredAreaByTarget.set(
					targetCode,
					(coveredAreaByTarget.get(targetCode) ?? 0) + overlapAreaM2,
				);
				continue;
			}
			if (indeterminate)
				undecidedPairs.push(
					`${sourceCode}|${targetCode} (${widthM.toFixed(1)} m, ${((100 * overlapAreaM2) / source.areaM2).toFixed(3)}% of source, ${((100 * overlapAreaM2) / target.areaM2).toFixed(3)}% of target)`,
				);
			if (widthM < adapter.sliverWidthM) {
				sliverPairCount += 1;
				widestSliverWidthM = Math.max(widestSliverWidthM ?? 0, widthM);
				continue;
			}
			narrowestOverlapWidthM = Math.min(narrowestOverlapWidthM, widthM);
			overlaps.push({ code: targetCode, overlapAreaM2 });
			coveredAreaByTarget.set(
				targetCode,
				(coveredAreaByTarget.get(targetCode) ?? 0) + overlapAreaM2,
			);
		}
		overlapsBySource.set(sourceCode, overlaps);
	}
	const unappliedExcludedPairs = [...declaredExcludedPairs].filter(
		(pair) => !appliedExcludedPairs.has(pair),
	);
	if (unappliedExcludedPairs.length > 0) {
		throw new Error(
			`${adapter.id}: excluded pairs do not exist in the declared geometry: ${unappliedExcludedPairs.slice(0, 10).join(", ")}`,
		);
	}
	const unappliedIncludedPairs = [...declaredIncludedPairs].filter(
		(pair) => !appliedIncludedPairs.has(pair),
	);
	if (unappliedIncludedPairs.length > 0)
		throw new Error(
			`${adapter.id}: included pairs do not overlap in the declared geometry: ${unappliedIncludedPairs.slice(0, 10).join(", ")}`,
		);
	if (misplacedIncludedPairs.length > 0)
		throw new Error(
			`${adapter.id}: included pairs are no longer near the ${adapter.sliverWidthM} m sliver rule, so need no review: ${misplacedIncludedPairs.slice(0, 10).join(", ")}`,
		);
	if (adapter.indeterminatePairs && indeterminateOverlapPairCount === 0)
		throw new Error(
			`${adapter.id}: no pair is near the ${adapter.sliverWidthM} m sliver rule, so indeterminatePairs decides nothing.`,
		);

	// A threshold is only trustworthy while no pair sits near it. Fail rather
	// than publish a split that a slightly different threshold would change.
	if (
		(widestSliverWidthM !== null &&
			widestSliverWidthM >= adapter.sliverWidthM / 2) ||
		narrowestOverlapWidthM < adapter.sliverWidthM * 2
	) {
		throw new Error(
			`${adapter.id}: sliver separation is ambiguous around ${adapter.sliverWidthM} m: widest sliver ${widestSliverWidthM?.toFixed(1)} m, narrowest overlap ${narrowestOverlapWidthM.toFixed(1)} m. Review ${undecidedPairs.length} pairs: ${undecidedPairs.slice(0, 20).join("; ")}.`,
		);
	}

	const sourceCoverage: Array<[string, number]> = [];
	const records = [...overlapsBySource].map(([sourceCode, overlaps]) => {
		const source = sources.geometries.get(sourceCode) as AreaGeometry;
		const coveredAreaM2 = overlaps.reduce(
			(total, overlap) => total + overlap.overlapAreaM2,
			0,
		);
		const coverage = coveredAreaM2 / source.areaM2;
		sourceCoverage.push([sourceCode, coverage]);
		return {
			source: {
				code: sourceCode,
				labels: labelsFor(
					adapter.id,
					areaLookup,
					adapter.from,
					sourceCode,
				),
				areaM2: Math.round(source.areaM2),
				coverage: round(coverage, 6),
			},
			targets: overlaps.map(
				({ code, overlapAreaM2 }): AreaOverlapTarget => ({
					code,
					labels: labelsFor(adapter.id, areaLookup, adapter.to, code),
					weight: round(overlapAreaM2 / coveredAreaM2, 6),
					overlapAreaM2: Math.round(overlapAreaM2),
					sourceShare: round(overlapAreaM2 / source.areaM2, 6),
					targetShare: round(
						overlapAreaM2 /
							(targets.geometries.get(code) as AreaGeometry)
								.areaM2,
						6,
					),
				}),
			),
		};
	});
	const targetCoverage: Array<[string, number]> = [...targets.geometries].map(
		([code, target]) => [
			code,
			(coveredAreaByTarget.get(code) ?? 0) / target.areaM2,
		],
	);

	const byCoverage = (left: [string, number], right: [string, number]) =>
		left[1] - right[1];
	sourceCoverage.sort(byCoverage);
	targetCoverage.sort(byCoverage);
	// A reviewed source is held to its own, declared lower bar, and only
	// while it needs one.
	const exceptions = adapter.coverageExceptions ?? {};
	const coverageOf = new Map(sourceCoverage);
	const staleExceptions = Object.keys(exceptions).filter((code) => {
		const coverage = coverageOf.get(code);
		return coverage === undefined || coverage >= adapter.minimumCoverage;
	});
	if (staleExceptions.length > 0)
		throw new Error(
			`${adapter.id}: coverage exceptions are for sources not below ${adapter.minimumCoverage} covered: ${staleExceptions.slice(0, 10).join(", ")}`,
		);
	for (const [side, coverage, minimumCoverage] of [
		["source", sourceCoverage, adapter.minimumCoverage],
		["target", targetCoverage, minimumTargetCoverage],
	] as const) {
		const below = coverage.filter(
			([code, value]) =>
				value <
				(side === "source"
					? (exceptions[code]?.minimumCoverage ?? minimumCoverage)
					: minimumCoverage),
		);
		if (below.length > 0) {
			throw new Error(
				`${adapter.id}: ${below.length} ${side} areas are less than ${minimumCoverage} covered: ${formatCodes(below)}`,
			);
		}
	}

	const endpoints = {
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
			new Set(
				records.flatMap((record) =>
					record.targets.map((target) => target.code),
				),
			),
			areaLookup,
		),
	};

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
				{
					side: "from" as const,
					...sources.provenance,
					...(adapter.sourceCodePattern
						? { sourceCodePattern: adapter.sourceCodePattern }
						: {}),
				},
				{ side: "to" as const, ...targets.provenance },
			],
			...(adapter.excludedPairs === undefined
				? {}
				: { excludedPairs: adapter.excludedPairs }),
			...(adapter.includedPairs === undefined
				? {}
				: { includedPairs: adapter.includedPairs }),
			...(adapter.indeterminatePairs === undefined
				? {}
				: { indeterminatePairs: adapter.indeterminatePairs }),
			...(adapter.coverageExceptions === undefined
				? {}
				: { coverageExceptions: adapter.coverageExceptions }),
			areaProjection: "EPSG:6933" as const,
			clipping: `polygon-clipping@${CLIPPING_VERSION}`,
			geometryRepair: ENCLOSED_HOLES_VERSION,
		},
		validation: {
			sourceNameConflicts: [],
			endpoints,
			overlap: {
				candidatePairCount,
				intersectingPairCount,
				sliverPairCount,
				...(adapter.indeterminatePairs === undefined
					? {}
					: { indeterminateOverlapPairCount }),
				sliverWidthM: adapter.sliverWidthM,
				widestSliverWidthM:
					widestSliverWidthM === null
						? null
						: round(widestSliverWidthM, 1),
				narrowestOverlapWidthM: round(narrowestOverlapWidthM, 1),
				minimumCoverage: adapter.minimumCoverage,
				...(adapter.minimumTargetCoverage === undefined
					? {}
					: { minimumTargetCoverageRequired: minimumTargetCoverage }),
				minimumSourceCoverage: round(sourceCoverage[0]?.[1] ?? 0, 6),
				minimumTargetCoverage: round(targetCoverage[0]?.[1] ?? 0, 6),
			},
		},
		records,
	};
	return {
		...artifactWithoutHash,
		contentHash: sha256(JSON.stringify(artifactWithoutHash)),
	};
};
