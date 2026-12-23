import { ATLAS_SCHEMA_VERSION } from "@uk-data-atlas/atlas-db";
import { datasetCoverageGapTables } from "../storage/datasetCoverageGaps.ts";
import { crosswalkInputSourceTables } from "../storage/crosswalkInputSources.ts";
import { licenceTables } from "../storage/licenceTables.ts";
import {
	type StatisticsAssemblyOptions,
	type StatisticsInput,
	type DatasetTopic,
} from "@uk-data-atlas/measures";
import { statisticsTables } from "../storage/index.ts";
import { declaredStatistics, directStatistics } from "@uk-data-atlas/measures";
import type { DirectParts } from "../statistics/directParts.ts";
import { withObservationSpool } from "../statistics/observationSpool.ts";
import {
	STATISTICS_DATASETS,
	UNSTORED_DATASETS,
} from "@uk-data-atlas/measures";
import { writeCachePart } from "../storage/index.ts";
import { servedFromRows } from "@uk-data-atlas/catalogue/node";
import { writeDatasetPayloads } from "../storage/index.ts";
import {
	payloadTable,
	writeSqliteIndex,
	writeSqliteTables,
} from "../storage/index.ts";
import {
	type LocationProjectionInventory,
	type LocationProjectionArtifact,
	type LocationParentProjectionArtifact,
} from "@uk-data-atlas/places";
import { locationProjectionTables } from "../storage/index.ts";
import { readStoredText } from "@uk-data-atlas/artifacts";
import { namedLocationTables } from "../storage/index.ts";
import { crosswalkTables } from "../storage/index.ts";
import { AREA_GEOGRAPHY_MISMATCH, areaTables } from "../storage/index.ts";
import { DatabaseSync } from "node:sqlite";
import { loadIdRegistries } from "../ids/idRegistries.ts";
import { verifyStableIds } from "../ids/databaseKeys.ts";
import { censusNationStatistics } from "../statistics/censusNationStatistics.ts";
import {
	CENSUS_NATION_TABLES,
	type CensusNationTable,
} from "../statistics/censusNationTables.ts";
import { censusSmallAreaStatistics } from "../statistics/censusSmallAreaStatistics.ts";
import {
	CENSUS_SMALL_AREA_TABLES,
	type CensusTable,
} from "../statistics/censusSmallAreaSource.ts";
import { sha256Hex } from "../lib/hash.ts";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
	artifactDirectory,
	closeAllReadOnlyDatabases,
} from "@uk-data-atlas/atlas-db";
import { boundaryReleaseTables } from "../storage/boundaryReleaseTables.ts";
import { readBuildBoundaryRegistry } from "../geographies/buildBoundaryRegistry.ts";
import { electionWinnerStatistics } from "../statistics/electionWinnerStatistics.ts";

/** Whether an earlier database holds ids that a rebuild could renumber. */
const hasStoredIds = (path: string) => {
	if (!existsSync(path)) return false;
	let database: DatabaseSync | undefined;
	try {
		database = new DatabaseSync(path, { readOnly: true });
		return (
			database
				.prepare("SELECT EXISTS (SELECT 1 FROM area_version) AS found")
				.get()?.found === 1
		);
	} catch {
		// Not a database this build made, so there are no ids to keep.
		return false;
	} finally {
		database?.close();
	}
};

const declared = new Map(
	STATISTICS_DATASETS.map((config) => [config.type, config]),
);

/** Every compiled dataset as statistics rows, read lazily one at a time. */
const statisticsInputs = (
	directory: string,
	entries: readonly {
		type: string;
		output: string;
		source: unknown;
		compiled: { sha256: string };
		direct?: true;
	}[],
	unstored: Readonly<Record<string, { reason: string; topic: DatasetTopic }>>,
	direct: DirectParts,
	options: StatisticsAssemblyOptions,
): StatisticsInput[] =>
	entries.flatMap((compiled): StatisticsInput[] => {
		// The rows are known by the compiled data they come from. The code that
		// compiled it can change without changing them.
		const entry = { ...compiled, fingerprint: compiled.compiled.sha256 };
		const read = () =>
			readFileSync(
				join(directory, `datasets/${entry.output}.json`),
				"utf8",
			);
		const config = declared.get(entry.type);
		if (config) {
			const hasDirect = direct.has(entry.type);
			if (entry.direct && !hasDirect)
				throw new Error(
					`${entry.type} has no compiled file and no direct rows`,
				);
			const statistics = hasDirect
				? directStatistics(
						config,
						() => direct.get(entry.type)!,
						entry,
						options,
					)
				: declaredStatistics(config, read, entry, options);
			if (
				entry.type === "general-election" ||
				entry.type === "local-election"
			)
				return [(areas) => electionWinnerStatistics(statistics(areas))];
			return [statistics];
		}
		if (entry.type in unstored) {
			const metadata = entry.source as {
				name?: string;
				source?: string;
				sourceUrl?: string;
				licence?: string;
				licenceUrl?: string;
				description?: string;
			};
			if (!metadata.source || !metadata.licence)
				throw new Error(
					`Dataset ${entry.type} needs a publisher and licence`,
				);
			return [
				{
					slug: entry.output,
					topic: unstored[entry.type]!.topic,
					title: metadata.name ?? entry.output,
					description:
						metadata.description ?? unstored[entry.type]!.reason,
					source: {
						publisher: metadata.source,
						url: metadata.sourceUrl,
						licence: metadata.licence,
						licenceUrl: metadata.licenceUrl,
					},
					fingerprint: entry.fingerprint,
					measures: [],
					periods: [],
					series: [],
					observations: () => [],
				},
			];
		}
		throw new Error(
			`Dataset ${entry.type} has no statistics configuration; add one or list it in UNSTORED_DATASETS.`,
		);
	});

/**
 * Build the shared atlas database. `unstored` adds types kept as payloads
 * to `UNSTORED_DATASETS`, so tests can cover a type no real dataset is.
 * `censusTables` are the census small-area tables stored, read from
 * `data/source`; a fixture without those files stores none.
 */
export const buildAtlasSqlite = (
	repositoryRoot: string,
	{
		unstored = {},
		censusTables = CENSUS_SMALL_AREA_TABLES,
		censusNationTables = censusTables.length === 0
			? []
			: CENSUS_NATION_TABLES,
		direct = new Map(),
		writeDatasetCache = true,
	}: {
		unstored?: Readonly<
			Record<string, { reason: string; topic: DatasetTopic }>
		>;
		censusTables?: readonly CensusTable[];
		/** The Scotland and Northern Ireland census tables stored, likewise. */
		censusNationTables?: readonly CensusNationTable[];
		/** Access to normalized rows by dataset type. */
		direct?: DirectParts;
		/** Scheduled builds generate the datasets part in a separate stage. */
		writeDatasetCache?: boolean;
	} = {},
) => {
	const directory = join(repositoryRoot, "data/build");
	mkdirSync(directory, { recursive: true });
	const path = join(directory, "atlas-base.sqlite");
	// Every id is the one its natural key was first given, from the committed
	// registries in pipeline/ids. A build only adds keys it has not met.
	const ids = loadIdRegistries(repositoryRoot);
	if (ids.empty && hasStoredIds(path))
		throw new Error(
			"There is an atlas database but no id registry, so a rebuild would renumber it. Restore pipeline/ids, or seed it from the database with `pnpm ids seed`.",
		);
	const payload = readFileSync(
		join(artifactDirectory(repositoryRoot), "terrain-catalogue.json"),
		"utf8",
	);
	const manifestPayload = readFileSync(
		join(directory, "datasets/dataset-manifest.json"),
		"utf8",
	);
	const manifest = JSON.parse(manifestPayload) as {
		datasets: {
			type: string;
			output: string;
			source: unknown;
			summary: unknown;
			compiled: { sha256: string; bytes: number };
			direct?: true;
		}[];
	};
	for (const key of ["type", "output"] as const) {
		if (
			new Set(manifest.datasets.map((entry) => entry[key])).size !==
			manifest.datasets.length
		)
			throw new Error(`Dataset manifest repeats a ${key}`);
	}
	const publicDirectory = artifactDirectory(repositoryRoot);
	const projectionDirectory = join(directory, "location-projections");
	const projectionPayload = readFileSync(
		join(projectionDirectory, "location-projection-inventory.json"),
		"utf8",
	);
	const projectionInventory: LocationProjectionInventory =
		JSON.parse(projectionPayload);
	if (
		projectionInventory.schemaVersion !== 1 ||
		!Array.isArray(projectionInventory.shards) ||
		!Array.isArray(projectionInventory.parentShards)
	)
		throw new Error(
			"Invalid location projection inventory before SQLite build.",
		);
	const readProjectionArtifact = (
		shard: LocationProjectionInventory["shards"][number],
	) => {
		const text = readStoredText(join(projectionDirectory, shard.artifact));
		const artifact:
			LocationProjectionArtifact | LocationParentProjectionArtifact =
			JSON.parse(text);
		if (
			artifact.schemaVersion !== 1 ||
			artifact.crosswalkId !== shard.crosswalkId ||
			artifact.contentHash !== shard.contentHash ||
			artifact.namedLocationInventoryHash !==
				projectionInventory.namedLocationInventoryHash ||
			artifact.crosswalkInventoryHash !==
				projectionInventory.crosswalkInventoryHash
		)
			throw new Error(
				`Location projection ${shard.artifact} does not match its inventory.`,
			);
		return artifact;
	};
	// Read only to write the projections part: held from here, they would be
	// the largest thing this stage keeps while it writes the tables.
	const readArtifacts = () =>
		projectionInventory.shards.map((shard) => {
			const artifact = readProjectionArtifact(shard);
			if (
				!("projections" in artifact) ||
				!Array.isArray(artifact.projections) ||
				artifact.projections.length !== shard.recordCount
			)
				throw new Error(
					`Invalid member projections in ${shard.artifact}`,
				);
			return artifact;
		});
	const readParentArtifacts = () =>
		projectionInventory.parentShards.map((shard) => {
			const artifact = readProjectionArtifact(shard);
			if (
				!("parentProjections" in artifact) ||
				!Array.isArray(artifact.parentProjections) ||
				artifact.parentProjections.length !== shard.recordCount
			)
				throw new Error(
					`Invalid parent projections in ${shard.artifact}`,
				);
			return artifact;
		});
	/** The documents the API and the build load whole, kept beside the database. */
	function* storedPayloads() {
		yield ["terrain-catalogue", payload] as const;
		yield ["dataset-manifest", manifestPayload] as const;
		for (const entry of manifest.datasets) {
			// A direct-only dataset has no file; its rows serve its payload.
			if (entry.direct) {
				if (!servedFromRows(entry.type))
					throw new Error(
						`${entry.type} has no compiled file and is not served from rows`,
					);
				continue;
			}
			const content = readFileSync(
				join(directory, "datasets", `${entry.output}.json`),
				"utf8",
			);
			if (
				Buffer.byteLength(content) !== entry.compiled.bytes ||
				sha256Hex(content) !== entry.compiled.sha256
			)
				throw new Error(
					`Compiled dataset ${entry.output} does not match its manifest`,
				);
			// Datasets served from rows are rebuilt into the cache instead.
			if (!servedFromRows(entry.type))
				yield [`dataset:${entry.output}`, content] as const;
		}
	}
	const registry = readBuildBoundaryRegistry(repositoryRoot);
	// Written in a call of its own, so the statistics it registers, the
	// largest thing this stage holds, are free before the payloads are rebuilt.
	withObservationSpool(directory, (recordObservations) => {
		const tables = {
			...areaTables(artifactDirectory(repositoryRoot), ids, registry),
			...boundaryReleaseTables(registry, ids),
			...crosswalkTables(artifactDirectory(repositoryRoot), ids),
			...namedLocationTables(artifactDirectory(repositoryRoot), ids),
			...statisticsTables(
				[
					...statisticsInputs(
						directory,
						manifest.datasets,
						{
							...UNSTORED_DATASETS,
							...unstored,
						},
						direct,
						{
							writerChecksObservationKeys: true,
							recordObservations,
						},
					),
					// After the declared datasets, whose measures and members
					// the census tables share.
					...censusSmallAreaStatistics(repositoryRoot, censusTables),
					...censusNationStatistics(
						repositoryRoot,
						censusNationTables,
					),
				],
				ids,
				new Map(
					manifest.datasets.map((entry) => [
						entry.output,
						{
							type: entry.type,
							sha256: entry.compiled.sha256,
							bytes: entry.compiled.bytes,
							payloadId: servedFromRows(entry.type)
								? null
								: `dataset:${entry.output}`,
						},
					]),
				),
			),
			...datasetCoverageGapTables(directory, manifest.datasets, direct),
			...licenceTables(registry, ids),
			...crosswalkInputSourceTables(repositoryRoot, ids),
		};
		writeSqliteIndex(
			path,
			{ schemaVersion: String(ATLAS_SCHEMA_VERSION) },
			{ ...tables, payload: payloadTable(storedPayloads()) },
			undefined,
			{ checkForeignKeysAfterLoad: true },
		);
	});
	const written = new DatabaseSync(path, { readOnly: true });
	try {
		if (Number(written.prepare(AREA_GEOGRAPHY_MISMATCH).get()?.n) !== 0)
			throw new Error("Area versions on another geography's release");
		verifyStableIds(written, ids);
	} finally {
		written.close();
	}
	ids.save();
	// Each component is written to a part that this stage owns. The generation
	// of each is taken from this database, as `atlas.sqlite` does not exist yet.
	writeCachePart(
		repositoryRoot,
		{
			component: "projections",
			write: (database) => {
				const tables = locationProjectionTables({
					artifacts: readArtifacts(),
					parentArtifacts: readParentArtifacts(),
				});
				for (const name of Object.keys(tables))
					database.exec(`DROP TABLE IF EXISTS ${name}`);
				writeSqliteTables(database, tables);
				database
					.prepare("INSERT OR REPLACE INTO payloads VALUES (?, ?)")
					.run(
						"location-projection-inventory",
						JSON.stringify(projectionInventory),
					);
			},
		},
		{ canonical: path },
	);
	if (writeDatasetCache) writeDatasetPayloads(repositoryRoot, path);
	// Nothing in this process may keep a part about to be read as new.
	closeAllReadOnlyDatabases();

	rmSync(join(publicDirectory, "location-projections.sqlite"), {
		force: true,
	});
	return path;
};
