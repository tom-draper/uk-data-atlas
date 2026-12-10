import {
	measureSeriesSourceKey,
	measureSeriesKey,
	observationArtifactName,
	type AnyMeasureObservationArtifact,
	type DataCatalog,
	type Measure,
	type MeasureSource,
	type MeasureTableArtifact,
} from "@uk-data-atlas/measures";

/** Validate every generated source against its canonical series and partition. */
export function validateObservationSeries(
	catalog: DataCatalog,
	observations: readonly AnyMeasureObservationArtifact[],
	tables: readonly MeasureTableArtifact[],
	datasets: ReadonlyMap<AnyMeasureObservationArtifact, string>,
): void {
	const key = (measure: Measure, source: MeasureSource) => {
		if (!measure.series)
			throw new Error(`Missing series identity for ${measure.id}.`);
		return measureSeriesSourceKey(measure.series, source);
	};
	const required = new Set<string>();
	for (const measure of catalog.measures)
		for (const source of measure.sources) {
			const identity = key(measure, source);
			if (required.has(identity))
				throw new Error(
					`Duplicate catalogue series source: ${identity}`,
				);
			required.add(identity);
		}
	const series = new Map<string, Measure[]>();
	const measuresById = new Map<string, Measure[]>();
	for (const measure of catalog.measures) {
		if (!measure.series)
			throw new Error(`Missing series identity for ${measure.id}.`);
		const id = measureSeriesKey(measure.series);
		series.set(id, [...(series.get(id) ?? []), measure]);
		measuresById.set(measure.id, [
			...(measuresById.get(measure.id) ?? []),
			measure,
		]);
	}
	const accept = (
		measure: Measure | undefined,
		source: MeasureSource | undefined,
		description: string,
	) => {
		if (!measure || !source)
			throw new Error(`No catalogue source matches ${description}.`);
		const identity = key(measure, source);
		if (!required.delete(identity))
			throw new Error(
				`Unexpected or duplicate observation series: ${identity}`,
			);
	};
	for (const artifact of observations) {
		const datasetId = datasets.get(artifact);
		if (!datasetId)
			throw new Error(
				`Missing observation dataset: ${artifact.measureId}`,
			);
		const candidates = series.get(artifact.measureId) ?? [];
		const matches = candidates.flatMap((measure) =>
			measure.sources
				.filter(
					(source) =>
						source.datasetId === datasetId &&
						source.sourceGeography.type ===
							artifact.sourceGeography.type &&
						source.sourceGeography.boundaryYear ===
							artifact.sourceGeography.boundaryYear,
				)
				.map((source) => ({ measure, source })),
		);
		if (matches.length > 1)
			throw new Error(
				`Ambiguous observation source: ${artifact.measureId}`,
			);
		const match = matches[0];
		accept(
			match?.measure,
			match?.source,
			`${artifact.measureId} on ${artifact.sourceGeography.type} ${artifact.sourceGeography.boundaryYear}`,
		);
	}
	for (const table of tables)
		for (const id of table.measures) {
			const matches =
				measuresById
					.get(id)
					?.flatMap((measure) =>
						measure.sources
							.filter(
								(candidate) =>
									candidate.datasetId === table.datasetId &&
									candidate.sourceGeography.type ===
										table.sourceGeography.type &&
									candidate.sourceGeography.boundaryYear ===
										table.sourceGeography.boundaryYear &&
									observationArtifactName(
										measure.id,
										candidate,
									) === table.id,
							)
							.map((source) => ({ measure, source })),
					) ?? [];
			if (matches.length > 1)
				throw new Error(
					`Ambiguous observation source: ${id} in ${table.id}`,
				);
			const match = matches[0];
			accept(match?.measure, match?.source, `${id} in ${table.id}`);
		}
	if (required.size)
		throw new Error(
			`Missing observation series: ${[...required].join(", ")}`,
		);
}
