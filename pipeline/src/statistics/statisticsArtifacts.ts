import { DatabaseSync } from "node:sqlite";
import {
	observationArtifactName,
	measureSeriesSourceKey,
	type DataCatalog,
	type MeasureSource,
} from "@uk-data-atlas/measures";
import {
	atlasBaseDatabasePath,
	statisticsReadPathPath,
} from "@uk-data-atlas/atlas-db";
import {
	rebuildStatisticsObservationText,
	type StatisticsReadPath,
} from "@uk-data-atlas/measures";
import { sha256Hex } from "../lib/hash.ts";
import type { ObservationSnapshot } from "./observationSnapshot.ts";
import { readJsonSync } from "../lib/json.ts";

export const statisticsArtifactReader = (
	database: DatabaseSync,
	catalog: DataCatalog,
	readPath: StatisticsReadPath,
	tables = new Map<string, string>(),
	snapshot?: ObservationSnapshot,
) => {
	if (readPath.dataCatalogHash !== catalog.contentHash)
		throw new Error(
			"Statistics selectors do not match the data catalogue.",
		);
	const names = new Set<string>();
	const seriesKeys = new Set<string>();
	const byId = new Map(
		catalog.measures.map((measure) => [measure.id, measure]),
	);
	const selectorFor = (measureId: string, source: MeasureSource) => {
		const identity = byId.get(measureId)?.series;
		if (!identity)
			throw new Error(`Missing series identity for ${measureId}.`);
		const key = measureSeriesSourceKey(identity, source);
		seriesKeys.add(key);
		const selector = readPath.series?.[key];
		if (!selector)
			throw new Error(`Missing statistics selector for ${key}.`);
		return selector;
	};
	const datasets = new Set(catalog.datasets.map((dataset) => dataset.id));
	for (const measure of catalog.measures) {
		for (const source of measure.sources) {
			const name = observationArtifactName(measure.id, source);
			if (!datasets.has(source.datasetId))
				throw new Error(
					`The data catalogue has no ${source.datasetId} dataset.`,
				);
			selectorFor(measure.id, source);
			names.add(name);
		}
	}
	for (const name of Object.keys(readPath.statistics ?? {}))
		if (!names.has(name))
			throw new Error(`Unexpected statistics selector: ${name}.`);
	if (readPath.series)
		for (const key of Object.keys(readPath.series))
			if (!seriesKeys.has(key))
				throw new Error(
					`Unexpected statistics series selector: ${key}.`,
				);
	for (const name of Object.keys(readPath.observations))
		throw new Error(`Artifact ${name} has no statistics read path.`);
	// A measure table's text depends on its selector alone, and every
	// measure of the table names the same one: 220 measures share 21 tables,
	// about 17 MB of text, which would otherwise be rebuilt for each.
	return (measureId: string, source: MeasureSource) => {
		const selector = selectorFor(measureId, source);
		const tableKey =
			"kind" in selector ? JSON.stringify(selector) : undefined;
		const cachedTable =
			tableKey === undefined ? undefined : tables.get(tableKey);
		if (cachedTable !== undefined) return cachedTable;
		const artifact = {
			measureId,
			sourceGeography: source.sourceGeography,
			periods: source.periods,
		};
		// For tables, the selector includes the artifact ID and all columns.
		// Other artifacts also depend on the caller's measure and period metadata.
		const snapshotKey =
			snapshot &&
			sha256Hex(
				tableKey ??
					JSON.stringify([
						observationArtifactName(measureId, source),
						selector,
						artifact,
					]),
			);
		let text =
			snapshotKey === undefined
				? undefined
				: snapshot?.read?.(snapshotKey);
		if (text === undefined) {
			text = rebuildStatisticsObservationText(
				database,
				selector,
				artifact,
			);
			if (snapshotKey !== undefined) snapshot?.write?.(snapshotKey, text);
		}
		if (tableKey !== undefined) tables.set(tableKey, text);
		return text;
	};
};

export const openStatisticsArtifactReader = (
	repositoryRoot: string,
	catalog: DataCatalog,
	snapshot?: ObservationSnapshot,
) => {
	const readPath = readJsonSync(
		statisticsReadPathPath(repositoryRoot),
	) as StatisticsReadPath;
	const database = new DatabaseSync(atlasBaseDatabasePath(repositoryRoot), {
		readOnly: true,
	});
	try {
		// These build readers repeatedly visit observations in series order.
		database.exec("PRAGMA mmap_size = 2147483648");
		return {
			database,
			readArtifact: statisticsArtifactReader(
				database,
				catalog,
				readPath,
				undefined,
				snapshot,
			),
		};
	} catch (error) {
		database.close();
		throw error;
	}
};
