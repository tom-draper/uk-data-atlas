import { CLIPPING_VERSION } from "@uk-data-atlas/clipping";
import { sha256 } from "@uk-data-atlas/artifacts";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import type { AreaLookup } from "@uk-data-atlas/areas";
import {
	BoundedClipper,
	BOUNDED_CLIPPING_VERSION,
	type ClipTask,
} from "@uk-data-atlas/geometry";
import {
	CrosswalkSpatialIndex,
	type AreaGeometry,
} from "@uk-data-atlas/geography";
import { labelsFor } from "../geographies/areaOverlap.ts";
import { ENCLOSED_HOLES_VERSION } from "@uk-data-atlas/geography";
import { readGeometries } from "@uk-data-atlas/areas";
import type { ExtentContinuityCrosswalkAdapter } from "@uk-data-atlas/relationships";
import type { ExtentContinuityCrosswalkArtifact } from "@uk-data-atlas/relationships";
import {
	reissuedSuccessor,
	validateEndpoint,
} from "@uk-data-atlas/relationships";
import { releaseKey } from "@uk-data-atlas/geography";
import {
	type Measured,
	claimedDifference,
	measureDifference,
	RETRY_PRECISIONS,
	measure,
} from "./extentContinuityMeasure.ts";
import { clipThreads } from "./clipThreads.ts";

// Every pair measured so far clips in under three seconds; a clip that runs
// this long has hit polygon-clipping's non-terminating case. Each one costs
// the full wait before its retry, and a cold build meets dozens.
const CLIP_TIMEOUT_MS = 10_000;

const indexAreas = (areas: Array<[string, AreaGeometry]>) =>
	new CrosswalkSpatialIndex(
		areas.map((area) => ({ value: area, bounds: area[1].bounds })),
	);

/**
 * Each item's task, made only as it is started: a finished generator keeps
 * its locals, so a list of them would hold every geometry they copied.
 */
function* lazily<Item, Result>(
	items: Item[],
	task: (item: Item) => ClipTask<Result>,
) {
	for (const item of items) yield task(item);
}

/** The rule a crosswalk's same-code differences were judged by, for the cache. */
export const DIFFERENCE_RULE = "claimed-by-another-area" as const;

/**
 * How many same-code pairs a release pair needs before its noise is measured
 * well enough to judge a recoded pair against.
 */
export const MINIMUM_NOISE_SAMPLE = 50;

/** The share of same-code pairs whose difference a recoded pair must match. */
const NOISE_QUANTILE = 0.99;

/**
 * Two areas whose sizes differ by more than this cannot differ only by noise,
 * so they are not clipped at all.
 */
const MINIMUM_AREA_RATIO = 0.9;

/**
 * The share of each other two areas must both keep to be realigned: the
 * same area to anyone looking at it, redrawn by a street or a field.
 */
export const REALIGNED_SHARE = 0.9;

type Realigned =
	ExtentContinuityCrosswalkArtifact["validation"]["continuity"]["realigned"][number];

const realignedEnough = (measured: Measured) =>
	measured.sourceShare >= REALIGNED_SHARE &&
	measured.targetShare >= REALIGNED_SHARE;

/**
 * Carry each area of one release onto the next where its extent held, as
 * identity: under the same code, or under a new one.
 *
 * GSS codes are meant to change when a boundary does, but a code can survive
 * a realignment, and a recycled code need not mean the same place. So a shared
 * code is only evidence. The two geometries' symmetric difference is judged by
 * its widest piece (twice area over perimeter), the rule the area-overlap
 * crosswalks use for slivers: independently generalised boundaries disagree
 * in strips a few metres wide, while a moved boundary leaves a piece hundreds
 * of metres wide, whatever the area's size. A share of area cannot make that
 * distinction, because the same strip is a larger share of a small area.
 *
 * A shared code is published when every piece is narrower than half
 * `sliverWidthM`. Where one is wider, only the land another area of the other
 * release holds is judged: a boundary that moved hands its land to a
 * neighbour, while coast or estuary one generalised outline includes and the
 * other leaves out belongs to no area there. Every 2010-set constituency the
 * whole difference once marked as changed between the 2018 and 2019 files
 * differed only in such unclaimed land. Judged so, a claimed piece within a
 * factor of two of the bound leaves the pair indeterminate, and beyond that
 * its extent changed; both are listed, as repair evidence for a later area
 * overlap or official lookup, and never treated as identity. So is a code the
 * clipper cannot measure.
 *
 * Codes also change without the boundary moving, as when a council is
 * reorganised and its wards are renumbered. A code only the first release
 * holds is then paired with a code only the second holds, under a stricter
 * rule, since a new code is itself a sign that something changed: their
 * difference must be no wider than the difference 99% of this release pair's
 * published same-code pairs stay within, which is how far the two releases'
 * generalisation drifts, and the two must choose only each other. A pair
 * released under a new code for a small realignment differs by little more
 * than that, and is listed for review rather than published.
 *
 * Where a publisher reissued every code at once, as ONS did when ITL codes
 * replaced NUTS codes, no code is shared to measure noise from. The adapter
 * then declares each code's successor, and the pair is judged as a shared
 * code is and published as reissued.
 *
 * A pair beyond noise whose overlap still keeps `REALIGNED_SHARE` of each,
 * choosing only each other, is listed as realigned: not identity, since its
 * extent did change, but the area that succeeded the other, which is how a
 * map carries a redrawn ward's history on.
 */
export const compileExtentContinuityCrosswalk = (
	repositoryRoot: string,
	adapter: ExtentContinuityCrosswalkAdapter,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup | undefined,
	readGeometry: typeof readGeometries = readGeometries,
): ExtentContinuityCrosswalkArtifact => {
	const sources = readGeometry(
		repositoryRoot,
		adapter.id,
		adapter.from,
		geometrySources,
	);
	const targets = readGeometry(
		repositoryRoot,
		adapter.id,
		adapter.to,
		geometrySources,
	);
	const sourceAreas = areaLookup?.get(
		releaseKey(adapter.from.geography, adapter.from.boundaryRelease),
	);
	const targetAreas = areaLookup?.get(
		releaseKey(adapter.to.geography, adapter.to.boundaryRelease),
	);
	type Continuity =
		ExtentContinuityCrosswalkArtifact["validation"]["continuity"];
	type Record = ExtentContinuityCrosswalkArtifact["records"][number];
	const records: Record[] = [];
	const changedExtent: Continuity["changedExtent"] = [];
	const unmeasured: Continuity["unmeasured"] = [];
	const realigned: Realigned[] = [];
	let sharedCodeCount = 0;
	const record = (
		sourceCode: string,
		targetCode: string,
		match: "same-code" | "reissued" | "recoded",
		measured: Measured & { claimedDifferenceM?: number },
	): Record => ({
		source: {
			code: sourceCode,
			labels: labelsFor(adapter.id, areaLookup, adapter.from, sourceCode),
		},
		targets: [
			{
				code: targetCode,
				labels: labelsFor(
					adapter.id,
					areaLookup,
					adapter.to,
					targetCode,
				),
				match,
				...measured,
			},
		],
	});
	// A geometry file can hold more than its release identifies, such as
	// English features in a Welsh release; only identified areas are compared.
	const identified = (
		geometries: Map<string, AreaGeometry>,
		areas: typeof sourceAreas,
	) => [...geometries].filter(([code]) => areas?.has(code));
	const sourceGeometries = identified(sources.geometries, sourceAreas);
	const targetGeometries = identified(targets.geometries, targetAreas);
	let sourceIndex: ReturnType<typeof indexAreas> | undefined;
	let targetIndex: ReturnType<typeof indexAreas> | undefined;
	let recoded: Continuity["recoded"];
	let continuousCount = 0;
	const clipper = new BoundedClipper(CLIP_TIMEOUT_MS, clipThreads());
	// A code the publisher reissued is compared with its new code as though
	// the code were shared.
	const successorOf = (code: string) =>
		reissuedSuccessor(adapter.reissuedCodes, code);
	const shared = sourceGeometries.flatMap(([code, source]) => {
		const successor = successorOf(code);
		const target = targets.geometries.get(successor);
		return target && targetAreas?.has(successor)
			? [{ code, successor, source, target }]
			: [];
	});
	const reached = new Set(shared.map(({ successor }) => successor));
	function* judge({
		code,
		successor,
		source,
		target,
	}: (typeof shared)[number]): ClipTask<{
		measured: Measured | { reason: string };
		claimed?: number | { reason: string };
	}> {
		const result = yield* measureDifference(source, target);
		if ("reason" in result) return { measured: result };
		const { measured, difference } = result;
		if (measured.widestDifferenceM < adapter.sliverWidthM / 2)
			return { measured };
		// Judge the difference by the land another area holds, not by
		// coast one outline draws and the other does not.
		const claimed = yield* claimedDifference(
			code,
			successor,
			difference,
			source,
			target,
			(sourceIndex ??= indexAreas(sourceGeometries)),
			(targetIndex ??= indexAreas(targetGeometries)),
		);
		return { measured, claimed };
	}
	try {
		clipper.run(lazily(shared, judge), ({ measured, claimed }, index) => {
			const { code, successor } = shared[index]!;
			const match = successor === code ? "same-code" : "reissued";
			sharedCodeCount += 1;
			if ("reason" in measured) {
				unmeasured.push({ code, reason: measured.reason });
				return;
			}
			if (claimed !== undefined) {
				if (typeof claimed !== "number") {
					unmeasured.push({ code, reason: claimed.reason });
					return;
				}
				const judged = { ...measured, claimedDifferenceM: claimed };
				if (claimed >= adapter.sliverWidthM / 2) {
					changedExtent.push({
						code,
						relation:
							claimed < adapter.sliverWidthM * 2
								? "indeterminate"
								: "changed",
						...judged,
					});
					if (realignedEnough(measured))
						realigned.push({
							code,
							successor,
							match,
							...measured,
						});
					return;
				}
				records.push(record(code, successor, match, judged));
				return;
			}
			records.push(record(code, successor, match, measured));
		});
		continuousCount = records.length;
		recoded = compareRecoded(
			clipper,
			adapter,
			records.map(
				({ targets: [target] }) =>
					target!.claimedDifferenceM ?? target!.widestDifferenceM,
			),
			sourceGeometries.filter(
				([code]) => !targetAreas?.has(successorOf(code)),
			),
			targetGeometries.filter(
				([code]) => !sourceAreas?.has(code) && !reached.has(code),
			),
			(sourceCode, targetCode, measured) =>
				records.push(
					record(sourceCode, targetCode, "recoded", measured),
				),
			(entry) => realigned.push(entry),
		);
	} finally {
		clipper.close();
	}
	records.sort((left, right) =>
		left.source.code.localeCompare(right.source.code),
	);
	changedExtent.sort(
		(left, right) =>
			right.widestDifferenceM - left.widestDifferenceM ||
			left.code.localeCompare(right.code),
	);
	unmeasured.sort((left, right) => left.code.localeCompare(right.code));
	realigned.sort((left, right) => left.code.localeCompare(right.code));
	const codes = new Set(records.map((entry) => entry.source.code));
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
					codes,
					areaLookup,
				),
				to: validateEndpoint(
					adapter.id,
					"to",
					adapter.to,
					new Set(records.map((entry) => entry.targets[0]!.code)),
					areaLookup,
				),
			},
			continuity: {
				sliverWidthM: adapter.sliverWidthM,
				differenceRule: DIFFERENCE_RULE,
				retryPrecisions: RETRY_PRECISIONS,
				...(adapter.reissuedCodes
					? { reissuedCodes: adapter.reissuedCodes }
					: {}),
				sourceAreaCount: sourceAreas?.size ?? 0,
				targetAreaCount: targetAreas?.size ?? 0,
				sharedCodeCount,
				continuousCount,
				changedExtent,
				unmeasured,
				recoded,
				realignedShare: REALIGNED_SHARE,
				realigned,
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
 * Pair the codes only the first release holds with those only the second
 * holds, where their extents match to within the release pair's noise.
 */
const compareRecoded = (
	clipper: BoundedClipper,
	adapter: ExtentContinuityCrosswalkAdapter,
	sameCodeWidths: number[],
	retired: Array<[string, AreaGeometry]>,
	introduced: Array<[string, AreaGeometry]>,
	publish: (
		sourceCode: string,
		targetCode: string,
		measured: Measured,
	) => void,
	realign: (entry: Realigned) => void,
): ExtentContinuityCrosswalkArtifact["validation"]["continuity"]["recoded"] => {
	if (retired.length === 0 || introduced.length === 0)
		return {
			status: "not-compared",
			reason: "No code is held by only one of the two releases on each side.",
		};
	if (sameCodeWidths.length < MINIMUM_NOISE_SAMPLE)
		return {
			status: "not-compared",
			reason: `Only ${sameCodeWidths.length} same-code pairs were published, fewer than the ${MINIMUM_NOISE_SAMPLE} needed to measure how far the releases' generalisation drifts.`,
		};
	const sorted = [...sameCodeWidths].sort((left, right) => left - right);
	const widthCeilingM =
		sorted[Math.ceil(sorted.length * NOISE_QUANTILE) - 1]!;
	const within = new Map<string, Array<[string, Measured]>>();
	const choosers = new Map<string, string[]>();
	const nearMisses: Array<{ code: string; candidate: string } & Measured> =
		[];
	const close: Array<{ code: string; candidate: string } & Measured> = [];
	const unmeasured: Array<{
		code: string;
		candidate: string;
		reason: string;
	}> = [];
	const introducedIndex = indexAreas(introduced);
	const pairs = retired.flatMap(([code, source]) =>
		introducedIndex
			.query(source.bounds)
			.filter(
				([, target]) =>
					Math.min(source.areaM2, target.areaM2) /
						Math.max(source.areaM2, target.areaM2) >=
					MINIMUM_AREA_RATIO,
			)
			.map(([candidate, target]) => ({
				code,
				candidate,
				source,
				target,
			})),
	);
	clipper.run(
		lazily(pairs, ({ source, target }) => measure(source, target)),
		(measured, index) => {
			const { code, candidate } = pairs[index]!;
			if ("reason" in measured) {
				unmeasured.push({ code, candidate, reason: measured.reason });
				return;
			}
			if (measured.widestDifferenceM <= widthCeilingM) {
				within.set(code, [
					...(within.get(code) ?? []),
					[candidate, measured],
				]);
				choosers.set(candidate, [
					...(choosers.get(candidate) ?? []),
					code,
				]);
			} else {
				if (measured.widestDifferenceM < adapter.sliverWidthM / 2)
					nearMisses.push({ code, candidate, ...measured });
				if (realignedEnough(measured))
					close.push({ code, candidate, ...measured });
			}
		},
	);
	// A pair is realigned only where neither side has a match within noise,
	// and each is the other's only close pair.
	const count = (codes: string[]) =>
		codes.reduce(
			(counts, code) => counts.set(code, (counts.get(code) ?? 0) + 1),
			new Map<string, number>(),
		);
	const closeCodes = count(close.map(({ code }) => code));
	const closeCandidates = count(close.map(({ candidate }) => candidate));
	for (const { code, candidate, ...measured } of close)
		if (
			!within.has(code) &&
			!choosers.has(candidate) &&
			closeCodes.get(code) === 1 &&
			closeCandidates.get(candidate) === 1
		)
			realign({
				code,
				successor: candidate,
				match: "recoded",
				...measured,
			});
	const ambiguous: Array<{ code: string; candidates: string[] }> = [];
	let matchedCount = 0;
	for (const [code, matches] of [...within].sort(([left], [right]) =>
		left.localeCompare(right),
	)) {
		const [only] = matches;
		if (matches.length === 1 && choosers.get(only![0])!.length === 1) {
			publish(code, only![0], only![1]);
			matchedCount += 1;
		} else
			ambiguous.push({
				code,
				candidates: matches.map(([candidate]) => candidate).sort(),
			});
	}
	return {
		status: "compared",
		widthCeilingM,
		noiseSampleCount: sorted.length,
		retiredCodeCount: retired.length,
		introducedCodeCount: introduced.length,
		matchedCount,
		ambiguous,
		nearMisses: nearMisses.sort(
			(left, right) =>
				left.widestDifferenceM - right.widestDifferenceM ||
				left.code.localeCompare(right.code),
		),
		unmeasured: unmeasured.sort(
			(left, right) =>
				left.code.localeCompare(right.code) ||
				left.candidate.localeCompare(right.candidate),
		),
	};
};
