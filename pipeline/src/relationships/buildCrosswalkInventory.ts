import { plannedCrosswalkArtifacts } from "../geographies/plannedBoundaries.ts";
import { buildPostcodeCrosswalks } from "../postcode-crosswalks/buildPostcodeCrosswalks.ts";
import { sourceInput } from "@uk-data-atlas/datasets";
import { POPULATION_ALLOCATION_VERSION } from "./populationOverlap.ts";
import { writeCrosswalkArtifact } from "./crosswalkArtifact.ts";
import {
	compileCrosswalksInWorkers,
	crosswalkWorkerCount,
	CrosswalkWorkerMemoryError,
} from "./crosswalkWorkers.ts";
import { readCompiledAreaLookup } from "./crosswalkBuildInputs.ts";
import { withCurrentAreas } from "./currentCrosswalkAreas.ts";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	readCrosswalkAdapters,
	type AreaOverlapCrosswalkAdapter,
	type BestFitCrosswalkAdapter,
	type CrosswalkAdapter,
	type GeometricContainmentCrosswalkAdapter,
	type PopulationOverlapCrosswalkAdapter,
	type PropertyCrosswalkAdapter,
	type ExtentContinuityCrosswalkAdapter,
} from "@uk-data-atlas/relationships";
import {
	compileCrosswalks,
	crosswalkInventoryEntry,
	crosswalkInventoryFromEntries,
	type AreaOverlapCrosswalkArtifact,
	type BestFitCrosswalkArtifact,
	type CrosswalkArtifact,
	type GeometricContainmentCrosswalkArtifact,
	type PropertyCrosswalkArtifact,
	type ExtentContinuityCrosswalkArtifact,
} from "./crosswalkCompiler.ts";
import {
	CONTAINMENT_TOLERANCE_M,
	geometryContainmentInputs,
} from "@uk-data-atlas/relationships";
import { DIFFERENCE_RULE, REALIGNED_SHARE } from "./extentContinuity.ts";
import { RETRY_PRECISIONS } from "./extentContinuityMeasure.ts";
import {
	addRelatedCodes,
	releaseCoverageOf,
	type RelatedCodesByRelease,
} from "@uk-data-atlas/relationships";
import { readGeometrySourceLookup } from "@uk-data-atlas/geometry";
import { ENCLOSED_HOLES_VERSION, releaseKey } from "@uk-data-atlas/geography";
import { sha256 } from "@uk-data-atlas/artifacts";
import { BOUNDED_CLIPPING_VERSION } from "@uk-data-atlas/geometry";
import { readStoredText, storedTextExists } from "@uk-data-atlas/artifacts";
import {
	artifactDirectory,
	configDirectory,
	buildLog,
	formatCount,
	formatDuration,
} from "@uk-data-atlas/atlas-db";

type GeometryCrosswalkAdapter =
	| AreaOverlapCrosswalkAdapter
	| ExtentContinuityCrosswalkAdapter
	| GeometricContainmentCrosswalkAdapter
	| BestFitCrosswalkAdapter;
type CleanContainmentAdapter = PropertyCrosswalkAdapter & {
	method: "clean-containment";
};

/**
 * Geometry overlays are deliberately expensive. A prior artifact is safe to
 * reuse only when it passes its own hash check and its declared geometry
 * inputs and numeric rules still match the current adapter.
 */
const reusableGeometryCrosswalk = (
	outputDirectory: string,
	adapter: GeometryCrosswalkAdapter,
	geometrySources: ReturnType<typeof readGeometrySourceLookup>,
):
	| AreaOverlapCrosswalkArtifact
	| ExtentContinuityCrosswalkArtifact
	| GeometricContainmentCrosswalkArtifact
	| BestFitCrosswalkArtifact
	| undefined => {
	const path = join(outputDirectory, "crosswalks", `${adapter.id}.json`);
	if (!storedTextExists(path)) return undefined;
	try {
		const artifact = JSON.parse(readStoredText(path)) as CrosswalkArtifact;
		if (artifact.method !== adapter.method) return undefined;
		if (artifact.provenance.geometryRepair !== ENCLOSED_HOLES_VERSION)
			return undefined;
		if (
			(artifact.method === "extent-continuity" ||
				artifact.method === "geometric-containment" ||
				artifact.method === "best-fit") &&
			artifact.provenance.boundedClipping !== BOUNDED_CLIPPING_VERSION
		)
			return undefined;
		const { contentHash, ...withoutHash } = artifact;
		if (contentHash !== sha256(JSON.stringify(withoutHash)))
			return undefined;
		if (
			artifact.id !== adapter.id ||
			artifact.quality !== adapter.quality ||
			JSON.stringify(artifact.from) !== JSON.stringify(adapter.from) ||
			JSON.stringify(artifact.to) !== JSON.stringify(adapter.to) ||
			JSON.stringify(artifact.weighting) !==
				JSON.stringify(adapter.weighting)
		)
			return undefined;
		if (artifact.method === "area-overlap") {
			const overlap = adapter as AreaOverlapCrosswalkAdapter;
			if (
				artifact.validation.overlap.sliverWidthM !==
					overlap.sliverWidthM ||
				artifact.validation.overlap.minimumCoverage !==
					overlap.minimumCoverage ||
				(artifact.validation.overlap.minimumTargetCoverageRequired ??
					artifact.validation.overlap.minimumCoverage) !==
					(overlap.minimumTargetCoverage ?? overlap.minimumCoverage)
			)
				return undefined;
			if (
				JSON.stringify(artifact.provenance.excludedPairs ?? {}) !==
					JSON.stringify(overlap.excludedPairs ?? {}) ||
				JSON.stringify(artifact.provenance.includedPairs ?? {}) !==
					JSON.stringify(overlap.includedPairs ?? {}) ||
				JSON.stringify(artifact.provenance.indeterminatePairs ?? {}) !==
					JSON.stringify(overlap.indeterminatePairs ?? {}) ||
				JSON.stringify(artifact.provenance.coverageExceptions ?? {}) !==
					JSON.stringify(overlap.coverageExceptions ?? {})
			)
				return undefined;
		} else if (artifact.method === "geometric-containment") {
			if (
				artifact.validation.containment.sliverWidthM !==
				(adapter as GeometricContainmentCrosswalkAdapter).sliverWidthM
			)
				return undefined;
		} else if (artifact.method === "best-fit") {
			if (
				artifact.validation.bestFit.sliverWidthM !==
				(adapter as BestFitCrosswalkAdapter).sliverWidthM
			)
				return undefined;
		} else if (
			artifact.method !== "extent-continuity" ||
			artifact.validation.continuity.sliverWidthM !==
				adapter.sliverWidthM ||
			artifact.validation.continuity.recoded === undefined ||
			JSON.stringify(artifact.validation.continuity.reissuedCodes) !==
				JSON.stringify(
					(adapter as ExtentContinuityCrosswalkAdapter).reissuedCodes,
				) ||
			artifact.validation.continuity.differenceRule !== DIFFERENCE_RULE ||
			JSON.stringify(artifact.validation.continuity.retryPrecisions) !==
				JSON.stringify(RETRY_PRECISIONS) ||
			artifact.validation.continuity.realignedShare !== REALIGNED_SHARE
		)
			return undefined;
		const sourceCodePattern =
			adapter.method === "area-overlap"
				? adapter.sourceCodePattern
				: undefined;
		const expected = [
			["from", adapter.from, sourceCodePattern],
			["to", adapter.to, undefined],
		] as const;
		for (const [side, endpoint, pattern] of expected) {
			const source = geometrySources.get(
				`${endpoint.geography}/${endpoint.boundaryRelease}`,
			);
			const input = artifact.provenance.inputs.find(
				(candidate) => candidate.side === side,
			);
			if (
				!source ||
				!input ||
				input.input !== source.input ||
				input.inputHash !== source.inputHash ||
				("sourceCodePattern" in input
					? input.sourceCodePattern
					: undefined) !== pattern
			)
				return undefined;
		}
		return artifact;
	} catch {
		return undefined;
	}
};

/**
 * A population overlap is reusable only while everything it was computed
 * from is unchanged: its rules, the area overlap it reweights (which must
 * itself be reused, and by the hash it had before any rename), and the block
 * geometry and counts.
 */
const reusablePopulationOverlap = (
	repositoryRoot: string,
	outputDirectory: string,
	adapter: PopulationOverlapCrosswalkAdapter,
	geometrySources: ReturnType<typeof readGeometrySourceLookup>,
	pairs: { id: string; contentHash: string } | undefined,
): CrosswalkArtifact | undefined => {
	const path = join(outputDirectory, "crosswalks", `${adapter.id}.json`);
	if (!pairs || !storedTextExists(path)) return undefined;
	try {
		const artifact = JSON.parse(readStoredText(path)) as CrosswalkArtifact;
		if (artifact.method !== "population-overlap") return undefined;
		if (
			artifact.provenance.populationAllocationVersion !==
			POPULATION_ALLOCATION_VERSION
		)
			return undefined;
		if (artifact.provenance.boundedClipping !== BOUNDED_CLIPPING_VERSION)
			return undefined;
		if (artifact.provenance.geometryRepair !== ENCLOSED_HOLES_VERSION)
			return undefined;
		const { contentHash, ...withoutHash } = artifact;
		const blocks = geometrySources.get(
			`${adapter.weighting.blocks.geography}/${adapter.weighting.blocks.boundaryRelease}`,
		);
		const populationHash = sha256(
			readFileSync(
				join(
					repositoryRoot,
					"data/source",
					sourceInput(adapter.population.input),
				),
				"utf8",
			),
		);
		const sameSource = (side: "from" | "to", pattern?: string) => {
			const endpoint = adapter[side];
			const source = geometrySources.get(
				`${endpoint.geography}/${endpoint.boundaryRelease}`,
			);
			const input = artifact.provenance.inputs.find(
				(candidate) => candidate.side === side,
			);
			return (
				source !== undefined &&
				input?.input === source.input &&
				input.inputHash === source.inputHash &&
				input.sourceCodePattern === pattern
			);
		};
		return contentHash === sha256(JSON.stringify(withoutHash)) &&
			JSON.stringify(artifact.weighting) ===
				JSON.stringify(adapter.weighting) &&
			JSON.stringify(artifact.from) === JSON.stringify(adapter.from) &&
			JSON.stringify(artifact.to) === JSON.stringify(adapter.to) &&
			artifact.validation.population.minimumCoverage ===
				adapter.minimumCoverage &&
			artifact.provenance.pairs.crosswalkId === pairs.id &&
			artifact.provenance.pairs.contentHash === pairs.contentHash &&
			blocks !== undefined &&
			artifact.provenance.blocks.input === blocks.input &&
			artifact.provenance.blocks.inputHash === blocks.inputHash &&
			artifact.provenance.population.input === adapter.population.input &&
			artifact.provenance.population.inputHash === populationHash &&
			artifact.provenance.population.codeColumn ===
				adapter.population.codeColumn &&
			artifact.provenance.population.valueColumn ===
				adapter.population.valueColumn &&
			sameSource("from", adapter.sourceCodePattern) &&
			sameSource("to")
			? artifact
			: undefined;
	} catch {
		return undefined;
	}
};

/**
 * Geometry validation is the expensive part of a clean-containment adapter.
 * Reuse it only when both geometry files, their correction manifests, the
 * published lookup, and the validation rules are exactly the current ones.
 */
const reusableCleanContainment = (
	repositoryRoot: string,
	outputDirectory: string,
	adapter: CleanContainmentAdapter,
	geometrySources: ReturnType<typeof readGeometrySourceLookup>,
): PropertyCrosswalkArtifact | undefined => {
	const path = join(outputDirectory, "crosswalks", `${adapter.id}.json`);
	if (!storedTextExists(path)) return undefined;
	try {
		const artifact = JSON.parse(
			readStoredText(path),
		) as PropertyCrosswalkArtifact;
		const { contentHash, ...withoutHash } = artifact;
		const expectedGeometryInputs = geometryContainmentInputs(
			repositoryRoot,
			geometrySources,
			adapter.from,
			adapter.to,
		);
		const inputHash = sha256(
			readFileSync(
				join(repositoryRoot, "data/source", sourceInput(adapter.input)),
				"utf8",
			),
		);
		const containment = artifact.validation.geometryContainment;
		return contentHash === sha256(JSON.stringify(withoutHash)) &&
			artifact.id === adapter.id &&
			artifact.method === adapter.method &&
			artifact.quality === adapter.quality &&
			JSON.stringify(artifact.from) ===
				JSON.stringify({
					geography: adapter.from.geography,
					boundaryRelease: adapter.from.boundaryRelease,
				}) &&
			JSON.stringify(artifact.to) ===
				JSON.stringify({
					geography: adapter.to.geography,
					boundaryRelease: adapter.to.boundaryRelease,
				}) &&
			JSON.stringify(artifact.weighting) ===
				JSON.stringify(adapter.weighting) &&
			artifact.provenance.input === adapter.input &&
			artifact.provenance.inputHash === inputHash &&
			JSON.stringify(artifact.provenance.corrections ?? []) ===
				JSON.stringify(
					Object.entries(adapter.targetCodeCorrections ?? {}).map(
						([sourceCode, correction]) => ({
							sourceCode,
							...correction,
						}),
					),
				) &&
			containment?.status === "checked" &&
			containment.toleranceM === CONTAINMENT_TOLERANCE_M &&
			JSON.stringify(containment.geometryInputs) ===
				JSON.stringify(expectedGeometryInputs)
			? artifact
			: undefined;
	} catch {
		return undefined;
	}
};

export const buildCrosswalkInventory = async (repositoryRoot: string) => {
	const workers = crosswalkWorkerCount();
	const outputDirectory = artifactDirectory(repositoryRoot);
	if (!existsSync(outputDirectory)) {
		throw new Error(
			`Create the API public directory before building: ${outputDirectory}`,
		);
	}
	const adapters = readCrosswalkAdapters(
		join(configDirectory(repositoryRoot), "crosswalk-adapters.json"),
	);
	const geometrySources = readGeometrySourceLookup(repositoryRoot);
	// Only a population overlap's pairs are needed whole after they are
	// checked: it reweights them. Every other artifact is reduced to its
	// inventory entry, so the build never holds all of them at once.
	const pairIds = new Set(
		adapters.flatMap((adapter) =>
			adapter.method === "population-overlap" ? [adapter.pairs] : [],
		),
	);
	const entries = new Map<
		string,
		ReturnType<typeof crosswalkInventoryEntry>
	>();
	const pairs = new Map<string, CrosswalkArtifact>();
	// What each release's areas are related to is counted as every artifact
	// passes through, so reporting it needs none of them read again.
	const related: RelatedCodesByRelease = new Map();
	const keep = (artifact: CrosswalkArtifact, retainPair = false) => {
		entries.set(artifact.id, crosswalkInventoryEntry(artifact));
		addRelatedCodes(related, artifact);
		if (retainPair && pairIds.has(artifact.id))
			pairs.set(artifact.id, artifact);
	};
	const reusableAdapters =
		process.env.DATA_BUILD_NO_CACHE === "1" ? [] : adapters;
	// Names come from the compiled areas, which no geometry input covers, so
	// each reused artifact is brought up to them. The lookup is bounded, and
	// dropped before the workers start, to leave them its memory.
	let renamedCount = 0;
	const reuse = (
		artifact: CrosswalkArtifact,
		areas: ReturnType<typeof readCompiledAreaLookup>["areaLookup"],
		pairsHash?: string,
	) => {
		const current = withCurrentAreas(artifact, areas, pairsHash);
		if (!current) return;
		if (current !== artifact) {
			writeCrosswalkArtifact(outputDirectory, current);
			renamedCount += 1;
		}
		keep(current, true);
	};
	const reuseCrosswalks = () => {
		const { areaLookup: areas } = readCompiledAreaLookup(
			outputDirectory,
			100_000,
		);
		// The hash each area overlap was stored with, which a population
		// overlap computed from it still names.
		const storedPairs = new Map<
			string,
			{ id: string; contentHash: string }
		>();
		for (const adapter of reusableAdapters) {
			let artifact: CrosswalkArtifact | undefined;
			if (adapter.method === "clean-containment") {
				artifact = reusableCleanContainment(
					repositoryRoot,
					outputDirectory,
					adapter as CleanContainmentAdapter,
					geometrySources,
				);
			} else if (
				adapter.method === "area-overlap" ||
				adapter.method === "extent-continuity" ||
				adapter.method === "geometric-containment" ||
				adapter.method === "best-fit"
			) {
				artifact = reusableGeometryCrosswalk(
					outputDirectory,
					adapter,
					geometrySources,
				);
			}
			if (!artifact) continue;
			const { id, contentHash } = artifact;
			reuse(artifact, areas);
			if (pairs.has(id)) storedPairs.set(id, { id, contentHash });
		}
		for (const adapter of reusableAdapters) {
			if (adapter.method !== "population-overlap") continue;
			const artifact = reusablePopulationOverlap(
				repositoryRoot,
				outputDirectory,
				adapter,
				geometrySources,
				storedPairs.get(adapter.pairs),
			);
			if (artifact)
				reuse(artifact, areas, pairs.get(adapter.pairs)!.contentHash);
		}
	};
	if (reusableAdapters.length > 0) reuseCrosswalks();
	const pending = adapters.filter((adapter) => !entries.has(adapter.id));
	const compactWorkers = Number(process.env.ATLAS_COMPACT_CROSSWALK_JOBS);
	const crosswalkMemoryMb = Number(process.env.ATLAS_CROSSWALK_MEMORY_MB);
	const inputSizes = new Map<string, number>();
	const inputSize = (endpoint: CrosswalkAdapter["from"]) => {
		const input = geometrySources.get(
			releaseKey(endpoint.geography, endpoint.boundaryRelease),
		)?.input;
		if (!input) return Infinity;
		let size = inputSizes.get(input);
		if (size === undefined) {
			size =
				statSync(join(repositoryRoot, "data/source", input), {
					throwIfNoEntry: false,
				})?.size ?? Infinity;
			inputSizes.set(input, size);
		}
		return size;
	};
	// Raw geometry size is a better estimate of worker memory than the
	// geography name. Output areas and population atoms have other costs.
	const parallelAdapters =
		workers === 1 &&
		process.env.CROSSWALK_WORKERS === undefined &&
		compactWorkers === 2 &&
		crosswalkMemoryMb >= 3584
			? pending.filter(
					(adapter) =>
						adapter.method !== "population-overlap" &&
						adapter.from.geography !== "outputArea" &&
						adapter.to.geography !== "outputArea" &&
						(adapter.method === "official-lookup" ||
							inputSize(adapter.from) + inputSize(adapter.to) <=
								100 * 1024 ** 2),
				)
			: [];
	buildLog.info(
		`Reusing ${formatCount(entries.size)} validated crosswalks and compiling ${formatCount(pending.length)} changed or uncached crosswalks`,
	);

	if (renamedCount > 0)
		buildLog.info(
			`Updated area names in ${formatCount(renamedCount)} reused crosswalks`,
		);

	// Geometry crosswalks take minutes each, so each is written as it compiles:
	// a build stopped part way reuses those on its next run, which revalidates
	// every one against its inputs before trusting it. Reused artifacts are
	// already on disk as they were checked, or as they were renamed.
	const report = (
		artifact: CrosswalkArtifact,
		seconds: number,
		retainPair = false,
	) => {
		keep(artifact, retainPair);
		buildLog.info(
			`Compiled ${artifact.id} (${artifact.method}) in ${formatDuration(seconds * 1000)}`,
		);
	};
	buildLog.info(
		`Compiling with ${formatCount(workers)} crosswalk worker${workers === 1 ? "" : "s"}`,
	);
	if (parallelAdapters.length > 1) {
		buildLog.info(
			`Compiling ${formatCount(parallelAdapters.length)} crosswalks with ${compactWorkers} workers`,
		);
		try {
			await compileCrosswalksInWorkers({
				repositoryRoot,
				outputDirectory,
				adapters: parallelAdapters,
				workers: compactWorkers,
				// The parent waits on the pool with a few hundred megabytes,
				// so the workers share the stage's memory. A worker keeps
				// geometry from earlier crosswalks and has reached 1.4 GB.
				heapMb: Math.floor(crosswalkMemoryMb / compactWorkers),
				onCompiled: (artifact, seconds) =>
					report(artifact, seconds, true),
			});
		} catch (error) {
			if (!(error instanceof CrosswalkWorkerMemoryError)) throw error;
			buildLog.info(
				`${error.message} Compiling remaining crosswalks serially.`,
			);
		}
	} else if (workers > 1) {
		const prior = new Map(
			[...pairs].map(([id, artifact]) => [
				id,
				{
					path: join(outputDirectory, "crosswalks", `${id}.json`),
					contentHash: artifact.contentHash,
				},
			]),
		);
		pairs.clear();
		await compileCrosswalksInWorkers({
			repositoryRoot,
			outputDirectory,
			adapters: pending,
			prior,
			workers,
			onCompiled: report,
		});
	}

	// Each worker loads its own releases. Load the parent's lookup only
	// once the pool has finished and freed its memory.
	const { areaLookup, areaInventoryHash } =
		readCompiledAreaLookup(outputDirectory);
	if (workers === 1) {
		let started = performance.now();
		for (const artifact of compileCrosswalks(
			repositoryRoot,
			pending.filter((adapter) => !entries.has(adapter.id)),
			areaLookup,
			geometrySources,
			pairs,
		)) {
			writeCrosswalkArtifact(outputDirectory, artifact);
			report(artifact, (performance.now() - started) / 1000);
			started = performance.now();
		}
	}

	const ordered = adapters.map((adapter) => {
		const entry = entries.get(adapter.id);
		if (!entry) throw new Error(`No compiled artifact for ${adapter.id}`);
		return entry;
	});
	for await (const artifact of buildPostcodeCrosswalks(
		repositoryRoot,
		geometrySources,
		areaLookup,
	)) {
		writeCrosswalkArtifact(outputDirectory, artifact);
		keep(artifact);
		ordered.push(entries.get(artifact.id)!);
	}
	for (const artifact of plannedCrosswalkArtifacts(areaLookup)) {
		writeCrosswalkArtifact(outputDirectory, artifact);
		keep(artifact);
		ordered.push(entries.get(artifact.id)!);
	}
	const inventory = crosswalkInventoryFromEntries(ordered, {
		areaInventoryHash,
		releases: releaseCoverageOf(related, areaLookup),
	});
	const inventoryPath = join(outputDirectory, "crosswalk-inventory.json");
	writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, "\t")}\n`);
	return { inventoryPath, crosswalkCount: ordered.length };
};
