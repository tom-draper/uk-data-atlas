import { geographyHealthReport } from "../checks/geographyHealthReport.ts";
import { build } from "esbuild";
import {
	correctionsReport,
	measureCompatibilityReport,
	measureCoverage,
	measureQuality,
} from "@uk-data-atlas/catalogue/node";
import { measureCapability } from "@uk-data-atlas/measures";
import { releaseKey } from "@uk-data-atlas/geography";
import { relationshipRepairsReport } from "@uk-data-atlas/relationships";
import { sha256 } from "@uk-data-atlas/artifacts";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readAtlasCatalogues } from "@uk-data-atlas/atlas-loader";
import { evidenceInputsHash } from "../evidence/evidenceInputsHash.ts";
import { buildEvidenceMeasure } from "../evidence/buildEvidenceMeasure.ts";
import {
	coveragePlanEvidence,
	reconciliationEvidence,
} from "../evidence/measureReports.ts";
import {
	writeEvidenceDocument,
	cachedEvidenceMeasure,
	removeUnlistedEvidenceDocuments,
} from "../evidence/evidenceDocumentStore.ts";
import { availableReconciliations } from "@uk-data-atlas/catalogue/node";
import {
	artifactDirectory,
	buildLog,
	formatCount,
	repoPath,
} from "@uk-data-atlas/atlas-db";

const repositoryRoot = resolve(import.meta.dirname, "../../..");

// Every measure converts through the same crosswalks: about 165 of them,
// 370 MB as stored, wanted by up to 89 measures each. The default cache holds
// 64 MB, so the measures cycling through them evicted each crosswalk before
// the next measure asked for it, and most of the stage's time went on reading
// the same crosswalks from SQLite again.
const CROSSWALK_CACHE_BYTES = 400 * 1024 * 1024;
const directory = artifactDirectory(repositoryRoot);

const write = (id: string, data: unknown) =>
	writeEvidenceDocument(directory, id, data);

const graph = await build({
	absWorkingDir: repositoryRoot,
	entryPoints: [fileURLToPath(import.meta.url)],
	bundle: true,
	write: false,
	metafile: true,
	platform: "node",
	format: "esm",
	target: "node24",
});
const compilerHash = sha256(
	Object.keys(graph.metafile.inputs)
		.sort()
		.map((path) => readFileSync(resolve(repositoryRoot, path), "utf8"))
		.join("\n"),
);

const inputsHash = (context: Parameters<typeof evidenceInputsHash>[1]) =>
	evidenceInputsHash(directory, context);

const main = () => {
	const context = readAtlasCatalogues(repositoryRoot, {
		loadEvidenceDocuments: false,
		// The release lists these documents, so it is written after them.
		loadAtlasRelease: false,
		// Coverage plans share a code-only lookup across measures.
		areaCacheRecords: 0,
		crosswalkCacheBytes: CROSSWALK_CACHE_BYTES,
	});
	const releaseAreaCodes = new Map<string, Set<string>>();
	const readAreaCodes = ({
		geography,
		boundaryRelease,
	}: {
		geography: string;
		boundaryRelease: string;
	}) => {
		const key = releaseKey(geography, boundaryRelease);
		let codes = releaseAreaCodes.get(key);
		if (!codes) {
			const areas = context.geographyResolver.releaseAreas(
				geography,
				boundaryRelease,
			);
			if (!areas) return undefined;
			codes = new Set(areas.keys());
			releaseAreaCodes.set(key, codes);
		}
		return codes;
	};
	const documents = [
		write("corrections", { status: 200, data: correctionsReport(null) }),
		write("geography-health", {
			status: 200,
			data: geographyHealthReport(context.geographyResolver, {
				geography: null,
				country: null,
				reach: null,
			}),
		}),
		write("relationship-repairs", {
			status: 200,
			data: relationshipRepairsReport(context.geographyResolver),
		}),
	];
	const sourceHash = inputsHash(context);
	const useCache = process.env.DATA_BUILD_NO_CACHE !== "1";
	// One process builds every measure. The boundary and crosswalk loaders
	// keep what they read, so each measure after the first is mostly
	// compilation: a process per measure re-read the same files 229 times and
	// took several times the CPU for the same documents.
	for (const measure of context.dataCatalog.measures) {
		documents.push(
			(useCache
				? cachedEvidenceMeasure(
						directory,
						measure.id,
						sourceHash,
						compilerHash,
					)
				: undefined) ??
				context.observationCache.withOversizedReads(() =>
					// Capability and coverage share their dry runs for this measure.
					buildEvidenceMeasure({ ...context }, measure.id, {
						measureQuality: (context, id) => {
							if (!context.measureCompatibilityInventory)
								throw new Error(
									"Measure compatibility is required to build evidence",
								);
							const quality = measureQuality(
								context.dataCatalog,
								context.measureCompatibilityInventory,
								id,
								context,
							);
							if (!quality)
								throw new Error(
									`No published measure quality record matches ${id}`,
								);
							return quality;
						},
						measureCoverage: (context, id) => {
							if (!context.measureCompatibilityInventory)
								throw new Error(
									"Measure compatibility is required to build evidence",
								);
							const coverage = measureCoverage(
								context.dataCatalog,
								context.measureCompatibilityInventory,
								id,
							);
							if (!coverage)
								throw new Error(
									`No published measure coverage record matches ${id}`,
								);
							return coverage;
						},
						measureCompatibility: (context, id) => {
							if (!context.measureCompatibilityInventory)
								throw new Error(
									"Measure compatibility is required to build evidence",
								);
							return measureCompatibilityReport(
								context.measureCompatibilityInventory,
								id,
							);
						},
						reconciliation: reconciliationEvidence,
						coveragePlan: (context, measure, target) =>
							coveragePlanEvidence(
								context,
								measure,
								target,
								readAreaCodes,
							),
						measureCapability,
						availableReconciliations,
						write,
						compilerHash,
						inputsHash: () => sourceHash,
					}),
				),
		);
		buildLog.detail(`Built evidence for ${measure.id}`);
	}
	const manifest = {
		schemaVersion: 1,
		dataCatalogHash: context.dataCatalog.contentHash,
		documents,
	};
	writeFileSync(
		join(directory, "evidence-documents.json"),
		`${JSON.stringify({ ...manifest, contentHash: sha256(JSON.stringify(manifest)) })}\n`,
	);
	const removed = removeUnlistedEvidenceDocuments(directory, documents);
	if (removed > 0)
		buildLog.detail(
			`Removed ${formatCount(removed)} unlisted evidence documents`,
		);
	buildLog.info(
		`Wrote evidence documents for ${formatCount(documents.length)} measures to ${repoPath(directory)}`,
	);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
