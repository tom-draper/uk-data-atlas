import { sourceInput } from "@uk-data-atlas/datasets";
import { CrosswalkSpatialIndex } from "@uk-data-atlas/geography";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLIPPING_VERSION } from "@uk-data-atlas/clipping";
import type { MultiPolygon } from "@uk-data-atlas/geography";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import type { AreaLookup } from "@uk-data-atlas/areas";
import {
	type AreaGeometry,
	areaMultiPolygon,
	areaBoundsIntersect as boundsIntersect,
	boundsOf,
	boxContainment,
	roundedMultiPolygon,
} from "@uk-data-atlas/geography";
import { labelsFor, round } from "../geographies/areaOverlap.ts";
import { ENCLOSED_HOLES_VERSION } from "@uk-data-atlas/geography";
import { readGeometries } from "@uk-data-atlas/areas";
import { multiPolygonAreaM2 } from "@uk-data-atlas/geometry/tiles";
import {
	BoundedClipper,
	BOUNDED_CLIPPING_VERSION,
	type ClipTask,
	clipStep,
} from "@uk-data-atlas/geometry";
import { clipThreads } from "./clipThreads.ts";
import { csvFields } from "@uk-data-atlas/artifacts";
import type { PopulationOverlapCrosswalkAdapter } from "@uk-data-atlas/relationships";
import type {
	CrosswalkArtifact,
	PopulationOverlapCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import { validateEndpoint } from "@uk-data-atlas/relationships";
import { sha256 } from "@uk-data-atlas/artifacts";

export const POPULATION_ALLOCATION_VERSION = 1;

// About a millimetre, for a retry when polygon-clipping's sweep line fails.
const RETRY_PRECISION = 1e8;

// A block clips in well under a millisecond; one that runs this long has hit
// polygon-clipping's non-terminating case.
const CLIP_TIMEOUT_MS = 30_000;

const readPopulation = (
	repositoryRoot: string,
	crosswalkId: string,
	{
		input,
		codeColumn,
		valueColumn,
	}: PopulationOverlapCrosswalkAdapter["population"],
) => {
	const content = readFileSync(
		join(repositoryRoot, "data/source", sourceInput(input)),
	);
	const [header, ...lines] = content
		.toString("utf8")
		.replace(/^\uFEFF/, "")
		.split(/\r?\n/)
		.filter((line) => line.length > 0);
	const columns = csvFields(header ?? "");
	const code = columns.indexOf(codeColumn);
	const value = columns.indexOf(valueColumn);
	if (code < 0 || value < 0)
		throw new Error(
			`${crosswalkId}: ${input} has no ${code < 0 ? codeColumn : valueColumn} column.`,
		);
	const population = new Map<string, number>();
	for (const [index, line] of lines.entries()) {
		const fields = csvFields(line);
		const count = Number(fields[value]);
		const area = fields[code]?.trim();
		if (!area || !Number.isFinite(count) || count < 0)
			throw new Error(
				`${crosswalkId}: ${input} row ${index + 2} has no usable ${codeColumn} and ${valueColumn}.`,
			);
		if (population.has(area))
			throw new Error(`${crosswalkId}: ${input} counts ${area} twice.`);
		population.set(area, count);
	}
	return { population, inputHash: sha256(content) };
};

/**
 * Reweight a published area-overlap crosswalk by resident population.
 *
 * An area weight assumes a source's people are spread evenly over its land,
 * and they rarely are: most of a rural constituency's area can hold few of its
 * residents. Here each building block's population is split among the source
 * and target pairs it falls in, in proportion to its area in each, so the
 * assumption of evenness shrinks from a whole source to one block, about 1,500
 * people for an LSOA.
 *
 * The pairs are the area-overlap crosswalk's own, which already settled which
 * overlaps are real and which are slivers where independently generalised
 * borders disagree. People a block puts into a source but none of its kept
 * targets are counted as `sliverPopulation`, not reassigned, and the build
 * fails if a source keeps less than `minimumCoverage` of its people.
 */
export const compilePopulationOverlapCrosswalk = (
	repositoryRoot: string,
	adapter: PopulationOverlapCrosswalkAdapter,
	geometrySources: GeometrySourceLookup,
	areaLookup: AreaLookup | undefined,
	pairs: CrosswalkArtifact | undefined,
	readGeometry: typeof readGeometries = readGeometries,
): PopulationOverlapCrosswalkArtifact => {
	if (!pairs || pairs.method !== "area-overlap")
		throw new Error(
			`${adapter.id}: ${adapter.pairs} must be a compiled area-overlap crosswalk.`,
		);
	if (
		JSON.stringify(pairs.from) !== JSON.stringify(adapter.from) ||
		JSON.stringify(pairs.to) !== JSON.stringify(adapter.to)
	)
		throw new Error(
			`${adapter.id}: ${adapter.pairs} relates different releases.`,
		);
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
	const blocks = readGeometry(
		repositoryRoot,
		adapter.id,
		adapter.weighting.blocks,
		geometrySources,
	);
	const { population, inputHash: populationHash } = readPopulation(
		repositoryRoot,
		adapter.id,
		adapter.population,
	);
	const uncounted = [...blocks.geometries.keys()].filter(
		(code) => !population.has(code),
	);
	const unmapped = [...population.keys()].filter(
		(code) => !blocks.geometries.has(code),
	);
	if (uncounted.length > 0 || unmapped.length > 0)
		throw new Error(
			`${adapter.id}: blocks and population disagree: ${uncounted.length} blocks have no count (${uncounted.slice(0, 5).join(", ")}), ${unmapped.length} counts have no block (${unmapped.slice(0, 5).join(", ")}).`,
		);

	const keptTargets = new Map<string, Map<string, number>>();
	for (const record of pairs.records) {
		if (!sources.geometries.has(record.source.code)) continue;
		keptTargets.set(
			record.source.code,
			new Map(
				record.targets.map((target) => [
					target.code,
					target.overlapAreaM2,
				]),
			),
		);
	}
	const sourceCodes = [...keptTargets.keys()].sort();
	const sourceIndex = new CrosswalkSpatialIndex(
		sourceCodes.map((value) => ({
			value,
			bounds: sources.geometries.get(value)!.bounds,
		})),
	);
	const clipper = new BoundedClipper(CLIP_TIMEOUT_MS, clipThreads());
	const containsBox = new Map<string, ReturnType<typeof boxContainment>>();
	const register = (key: string, area: AreaGeometry) => {
		const coordinates = areaMultiPolygon(area);
		clipper.register(key, coordinates);
		containsBox.set(
			key,
			boxContainment({ type: "MultiPolygon", coordinates }),
		);
	};
	for (const code of sourceCodes)
		register(`source/${code}`, sources.geometries.get(code)!);
	for (const code of new Set(
		[...keptTargets.values()].flatMap((kept) => [...kept.keys()]),
	))
		register(`target/${code}`, targets.geometries.get(code)!);

	// A failed clip is retried at a millimetre's precision; a registered
	// operand is rounded by clipping the rounded block against it.
	function* intersectionAreaM2(
		block: MultiPolygon,
		areaM2: number,
		bounds: AreaGeometry["bounds"],
		other: string,
	): ClipTask<
		{ geometry: MultiPolygon; areaM2: number } | { reason: string }
	> {
		const containment = containsBox.get(other)!(bounds);
		// The clipper still has to merge overlapping pieces of a multipart block.
		if (
			containment === "interior" &&
			block.length === 1 &&
			block[0]!.length === 1
		)
			return { geometry: block, areaM2 };
		if (containment === "outside") return { geometry: [], areaM2: 0 };
		const first = yield* clipStep("intersection", block, other, bounds);
		const clipped =
			first.status === "clipped"
				? first
				: yield* clipStep(
						"intersection",
						roundedMultiPolygon(block, RETRY_PRECISION),
						other,
					);
		return clipped.status === "clipped"
			? {
					geometry: clipped.geometry,
					areaM2: multiPolygonAreaM2(clipped.geometry),
				}
			: {
					reason:
						first.status === "failed"
							? `${first.reason} Retried at 1e-8 degrees: ${clipped.status === "failed" ? clipped.reason : ""}`
							: "",
				};
	}

	const sourcePopulation = new Map<string, number>();
	const pairPopulation = new Map<string, Map<string, number>>();
	const unmeasuredBlocks: PopulationOverlapCrosswalkArtifact["validation"]["population"]["unmeasuredBlocks"] =
		[];
	let blockPopulation = 0;
	let outsidePopulation = 0;
	const sortedBlocks = [...blocks.geometries].sort(([left], [right]) =>
		left.localeCompare(right),
	);
	// One task per block: where its people fall, committed in block order.
	function* placeBlock(
		block: AreaGeometry,
		count: number,
	): ClipTask<
		| { failure: string }
		| {
				placed: number;
				blockSources: Map<string, number>;
				blockPairs: Map<string, Map<string, number>>;
		  }
	> {
		const blockGeometry = areaMultiPolygon(block);
		const blockSources = new Map<string, number>();
		const blockPairs = new Map<string, Map<string, number>>();
		let placed = 0;
		for (const sourceCode of sourceIndex.query(block.bounds)) {
			const source = sources.geometries.get(sourceCode)!;
			if (!boundsIntersect(block.bounds, source.bounds)) continue;
			const inSource = yield* intersectionAreaM2(
				blockGeometry,
				block.areaM2,
				block.bounds,
				`source/${sourceCode}`,
			);
			if ("reason" in inSource) return { failure: inSource.reason };
			if (inSource.areaM2 <= 0) continue;
			const share = Math.min(1, inSource.areaM2 / block.areaM2);
			placed += share;
			blockSources.set(sourceCode, count * share);
			const pieceBounds = boundsOf(inSource.geometry);
			for (const targetCode of keptTargets.get(sourceCode)!.keys()) {
				const target = targets.geometries.get(targetCode)!;
				if (!boundsIntersect(pieceBounds, target.bounds)) continue;
				const inPair = yield* intersectionAreaM2(
					inSource.geometry,
					inSource.areaM2,
					pieceBounds,
					`target/${targetCode}`,
				);
				if ("reason" in inPair) return { failure: inPair.reason };
				if (inPair.areaM2 <= 0) continue;
				const byTarget =
					blockPairs.get(sourceCode) ?? new Map<string, number>();
				byTarget.set(
					targetCode,
					(byTarget.get(targetCode) ?? 0) +
						count * Math.min(1, inPair.areaM2 / block.areaM2),
				);
				blockPairs.set(sourceCode, byTarget);
			}
		}
		return { placed, blockSources, blockPairs };
	}
	function* tasks() {
		for (const [blockCode, block] of sortedBlocks) {
			const count = population.get(blockCode)!;
			yield count === 0 || block.areaM2 <= 0
				? (function* (): ReturnType<typeof placeBlock> {
						return {
							placed: 0,
							blockSources: new Map(),
							blockPairs: new Map(),
						};
					})()
				: placeBlock(block, count);
		}
	}
	try {
		clipper.run(tasks(), (placement, index) => {
			const [blockCode, block] = sortedBlocks[index]!;
			const count = population.get(blockCode)!;
			blockPopulation += count;
			if (count === 0 || block.areaM2 <= 0) return;
			if ("failure" in placement) {
				const failure = placement.failure;
				unmeasuredBlocks.push({
					code: blockCode,
					population: count,
					reason: failure,
				});
				return;
			}
			const { placed, blockSources, blockPairs } = placement;
			// Boundary overlaps can put more than one block's population in the
			// source set. Share that block proportionally and commit only after all
			// its intersections have succeeded.
			const scale = 1 / Math.max(1, placed);
			for (const [sourceCode, people] of blockSources)
				sourcePopulation.set(
					sourceCode,
					(sourcePopulation.get(sourceCode) ?? 0) + people * scale,
				);
			for (const [sourceCode, targets] of blockPairs) {
				const totals =
					pairPopulation.get(sourceCode) ?? new Map<string, number>();
				for (const [targetCode, people] of targets)
					totals.set(
						targetCode,
						(totals.get(targetCode) ?? 0) + people * scale,
					);
				pairPopulation.set(sourceCode, totals);
			}
			outsidePopulation += count * Math.max(0, 1 - placed);
		});
	} finally {
		clipper.close();
	}

	// Every source's people, from every block, reach each target.
	const targetPopulation = new Map<string, number>();
	for (const byTarget of pairPopulation.values())
		for (const [code, people] of byTarget)
			targetPopulation.set(
				code,
				(targetPopulation.get(code) ?? 0) + people,
			);

	let assignedPopulation = 0;
	let droppedPairCount = 0;
	const { minimumShare } = adapter.weighting;
	// Coverage is judged before pairs under the minimum share are dropped:
	// those people were measured, and are left out on purpose.
	const coverage: Array<[string, number]> = [];
	const records = sourceCodes.map((sourceCode) => {
		const people = sourcePopulation.get(sourceCode) ?? 0;
		const byTarget: Map<string, number> =
			pairPopulation.get(sourceCode) ?? new Map();
		const measured = [...byTarget.values()].reduce(
			(sum, value) => sum + value,
			0,
		);
		if (people <= 0 || measured <= 0)
			throw new Error(
				`${adapter.id}: ${sourceCode} holds no population from ${adapter.weighting.blocks.geography}/${adapter.weighting.blocks.boundaryRelease}.`,
			);
		coverage.push([sourceCode, measured / people]);
		const pairs = [...keptTargets.get(sourceCode)!].filter(
			([targetCode]) =>
				minimumShare === undefined ||
				(byTarget.get(targetCode) ?? 0) / people >= minimumShare,
		);
		droppedPairCount += keptTargets.get(sourceCode)!.size - pairs.length;
		const kept = pairs.reduce(
			(sum, [targetCode]) => sum + (byTarget.get(targetCode) ?? 0),
			0,
		);
		if (kept <= 0)
			throw new Error(
				`${adapter.id}: ${sourceCode} has no target holding ${minimumShare} of its population.`,
			);
		assignedPopulation += kept;
		return {
			source: {
				code: sourceCode,
				labels: labelsFor(
					adapter.id,
					areaLookup,
					adapter.from,
					sourceCode,
				),
				population: Math.round(people),
				coverage: round(Math.min(1, kept / people), 6),
			},
			targets: pairs
				.sort(([left], [right]) => left.localeCompare(right))
				.map(([targetCode, overlapAreaM2]) => {
					const pairPeople = byTarget.get(targetCode) ?? 0;
					return {
						code: targetCode,
						labels: labelsFor(
							adapter.id,
							areaLookup,
							adapter.to,
							targetCode,
						),
						weight: round(pairPeople / kept, 6),
						population: Math.round(pairPeople),
						sourceShare: round(Math.min(1, pairPeople / people), 6),
						targetShare: round(
							Math.min(
								1,
								pairPeople /
									(targetPopulation.get(targetCode) ?? 1),
							),
							6,
						),
						overlapAreaM2,
					};
				}),
		};
	});
	const below = coverage.filter(
		([, share]) => share < adapter.minimumCoverage,
	);
	if (below.length > 0)
		throw new Error(
			`${adapter.id}: ${below.length} sources keep less than ${adapter.minimumCoverage} of their population: ${below
				.slice(0, 10)
				.map(([code, share]) => `${code} (${share.toFixed(4)})`)
				.join(", ")}`,
		);
	const sliverPopulation =
		[...sourcePopulation.values()].reduce((sum, value) => sum + value, 0) -
		assignedPopulation;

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
			pairs: { crosswalkId: pairs.id, contentHash: pairs.contentHash },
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
			blocks: blocks.provenance,
			population: {
				input: adapter.population.input,
				inputHash: populationHash,
				codeColumn: adapter.population.codeColumn,
				valueColumn: adapter.population.valueColumn,
			},
			areaProjection: "EPSG:6933" as const,
			clipping: `polygon-clipping@${CLIPPING_VERSION}`,
			geometryRepair: ENCLOSED_HOLES_VERSION,
			boundedClipping: BOUNDED_CLIPPING_VERSION,
			populationAllocationVersion: POPULATION_ALLOCATION_VERSION,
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
					new Set(
						records.flatMap((record) =>
							record.targets.map((target) => target.code),
						),
					),
					areaLookup,
				),
			},
			population: {
				minimumCoverage: adapter.minimumCoverage,
				blockCount: blocks.geometries.size,
				blockPopulation,
				assignedPopulation: Math.round(assignedPopulation),
				sliverPopulation: Math.round(sliverPopulation),
				outsidePopulation: Math.round(outsidePopulation),
				unmeasuredBlocks,
				minimumSourceCoverage: round(
					Math.min(...coverage.map(([, share]) => share)),
					6,
				),
				...(minimumShare === undefined ? {} : { droppedPairCount }),
			},
		},
		records,
	};
	return {
		...artifactWithoutHash,
		contentHash: sha256(JSON.stringify(artifactWithoutHash)),
	};
};
