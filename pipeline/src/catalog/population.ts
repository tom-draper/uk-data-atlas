import type { CatalogManifest } from "./manifest.ts";
import type {
	Measure,
	MeasureObservationArtifact,
	MeasureSource,
} from "@uk-data-atlas/catalogue/node";
import { sha256 } from "./values.ts";
import { countriesFor } from "@uk-data-atlas/catalogue/node";
import { measureSeriesKey } from "@uk-data-atlas/measures";
import type { CatalogueRows, RowSource } from "./rows.ts";

const populationSeries = { measure: "population" } as const;

/** The periods of a population partition, each code checked against its pattern. */
const partitionPeriods = (
	rows: CatalogueRows,
	source: Omit<RowSource, "series">,
	codePattern: RegExp,
	periods?: string[],
): MeasureObservationArtifact["periods"] => {
	const read = rows.periods({ ...source, series: populationSeries }, periods);
	if (read.length === 0)
		throw new Error(`${source.datasetId} has no population periods`);
	for (const { period, records } of read)
		for (const { areaCode } of records)
			if (!codePattern.test(areaCode))
				throw new Error(
					`${source.datasetId}.${period}: unsupported area code ${areaCode}`,
				);
	return read;
};

const localAuthorityPopulationRecords = (rows: CatalogueRows) => {
	const periods = partitionPeriods(
		rows,
		{
			datasetId: "population-uk",
			geography: "localAuthority",
			boundaryYear: 2023,
		},
		/^[ENSW]\d{8}$/,
	);
	const codes = (period: (typeof periods)[number]) =>
		period.records.map((record) => record.areaCode).join(",");
	if (periods.some((period) => codes(period) !== codes(periods[0]!)))
		throw new Error(
			"population-uk: local-authority codes change between periods",
		);
	return periods;
};

/**
 * The estimates each nation publishes for its own areas. The councils of
 * National Records of Scotland and the districts of NISRA share
 * population-uk's 2023 local-authority partition. The API chooses between
 * them by the measure's dataset preference, which puts the nations' own
 * figures first for their areas and population-uk for the whole partition.
 */
const NATIONAL_PARTITIONS = [
	{
		datasetId: "population-lsoa",
		geography: "lsoa",
		boundaryYear: 2021,
		codePattern: /^[EW]01\d{6}$/,
		note: "ONS mid-year estimates for the 2021 lower layer super output areas of England and Wales.",
	},
	{
		datasetId: "population-data-zone-scotland",
		geography: "dataZone",
		boundaryYear: 2022,
		codePattern: /^S01\d{6}$/,
		note: "National Records of Scotland small-area estimates for Scotland's 2022 data zones.",
	},
	{
		datasetId: "population-data-zone-ni",
		geography: "dataZone",
		boundaryYear: 2021,
		codePattern: /^N20\d{6}$/,
		note: "NISRA small-area estimates for Northern Ireland's 2021 data zones, from mid-2021.",
	},
	{
		datasetId: "population-council-scotland",
		geography: "localAuthority",
		boundaryYear: 2023,
		codePattern: /^S12\d{6}$/,
		note: "National Records of Scotland estimates for Scotland's councils from mid-1981, including the revised mid-2023 and mid-2024.",
	},
	{
		datasetId: "population-district-ni",
		geography: "localAuthority",
		boundaryYear: 2023,
		codePattern: /^N09\d{6}$/,
		note: "NISRA estimates for Northern Ireland's districts from mid-2001.",
	},
] as const;

/** A nation's own estimates as a source of the measure, with its observations. */
const nationalPartition = (
	{ manifestPath, datasets }: CatalogManifest,
	rows: CatalogueRows,
	partition: (typeof NATIONAL_PARTITIONS)[number],
): { source: MeasureSource; observations: MeasureObservationArtifact } => {
	const { datasetId, geography, boundaryYear, codePattern, note } = partition;
	const dataset = datasets.find(({ id }) => id === datasetId);
	if (!dataset)
		throw new Error(`${manifestPath} has no ${datasetId} dataset`);
	const periods = partitionPeriods(
		rows,
		{ datasetId, geography, boundaryYear },
		codePattern,
	);
	const recordCount = periods.reduce(
		(total, period) => total + period.records.length,
		0,
	);
	if (recordCount !== dataset.summary.dataRecordCount)
		throw new Error(
			`${datasetId}: expected ${dataset.summary.dataRecordCount} records from the manifest, found ${recordCount}`,
		);
	const measureId = measureSeriesKey(populationSeries);
	const sourceGeography = { type: geography, boundaryYear };
	const latest = periods.at(-1)!;
	return {
		source: {
			datasetId,
			periods: periods.map(({ period }) => period),
			sourceGeography,
			observationArtifact: `${datasetId}-observations`,
			coverage: {
				kind: "partial",
				countries: countriesFor(latest.records),
				recordCount: latest.records.length,
				note,
			},
		},
		observations: {
			schemaVersion: 1,
			contentHash: sha256(
				JSON.stringify({
					schemaVersion: 1,
					measureId,
					sourceGeography,
					periods,
				}),
			),
			measureId,
			sourceGeography,
			periods,
		},
	};
};

/**
 * The population estimate from its source partitions: 2022 wards, local
 * authorities for every mid-year, ONS's own constituency estimates, and each
 * nation's own small-area estimates.
 */
export const compilePopulation = (
	{ manifestPath, datasets }: CatalogManifest,
	rows: CatalogueRows,
): {
	measure: Measure;
	wardObservations: MeasureObservationArtifact;
	localAuthorityObservations: MeasureObservationArtifact;
	constituencyObservations: MeasureObservationArtifact;
	nationalObservations: Array<{
		datasetId: string;
		observations: MeasureObservationArtifact;
	}>;
} => {
	const seriesKey = measureSeriesKey({ measure: "population" });
	const population = datasets.find((dataset) => dataset.id === "population");
	if (!population)
		throw new Error(`${manifestPath} has no population dataset`);
	const populationUk = datasets.find(
		(dataset) => dataset.id === "population-uk",
	);
	if (!populationUk)
		throw new Error(`${manifestPath} has no population-uk dataset`);
	const [{ records }] = partitionPeriods(
		rows,
		{ datasetId: "population", geography: "ward", boundaryYear: 2023 },
		/^[EW]\d{8}$/,
		["2022"],
	) as [MeasureObservationArtifact["periods"][number]];
	if (records.length !== population.summary.dataRecordCount) {
		throw new Error(
			`population: expected ${population.summary.dataRecordCount} records from the manifest, found ${records.length}`,
		);
	}
	if (
		population.summary.boundaryYears.length !== 1 ||
		population.summary.boundaryYears[0] !== 2023
	) {
		throw new Error(
			`${manifestPath}: population must declare boundary year 2023`,
		);
	}
	const countries = countriesFor(records);
	// ONS's own constituency estimates, one partition per mid-year.
	const constituencyPeriods = partitionPeriods(
		rows,
		{
			datasetId: "population-constituency",
			geography: "constituency",
			boundaryYear: 2024,
		},
		/^(E14|W07)\d{6}$/,
	);
	const constituencyDataset = datasets.find(
		(dataset) => dataset.id === "population-constituency",
	);
	if (!constituencyDataset)
		throw new Error(
			`${manifestPath} has no population-constituency dataset`,
		);
	const constituencyRecordCount = constituencyPeriods.reduce(
		(total, period) => total + period.records.length,
		0,
	);
	if (
		constituencyRecordCount !== constituencyDataset.summary.dataRecordCount
	) {
		throw new Error(
			`population-constituency: expected ${constituencyDataset.summary.dataRecordCount} records from the manifest, found ${constituencyRecordCount}`,
		);
	}
	const constituencyContent = JSON.stringify({
		schemaVersion: 1,
		measureId: seriesKey,
		sourceGeography: { type: "constituency", boundaryYear: 2024 },
		periods: constituencyPeriods,
	});
	const localAuthorityPeriods = localAuthorityPopulationRecords(rows);
	const localAuthorityRecords = localAuthorityPeriods.flatMap(
		(period) => period.records,
	);
	if (localAuthorityRecords.length !== populationUk.summary.dataRecordCount) {
		throw new Error(
			`population-uk: expected ${populationUk.summary.dataRecordCount} records from the manifest, found ${localAuthorityRecords.length}`,
		);
	}
	if (localAuthorityPeriods.length !== populationUk.summary.datasetCount) {
		throw new Error(
			`population-uk: expected ${populationUk.summary.datasetCount} periods from the manifest, found ${localAuthorityPeriods.length}`,
		);
	}
	if (
		populationUk.summary.boundaryYears.length !== 1 ||
		populationUk.summary.boundaryYears[0] !== 2023
	) {
		throw new Error(
			`${manifestPath}: population-uk must declare boundary year 2023`,
		);
	}
	const national = NATIONAL_PARTITIONS.map((partition) => ({
		datasetId: partition.datasetId,
		...nationalPartition({ manifestPath, datasets }, rows, partition),
	}));
	const measure: Measure = {
		id: "population",
		label: "Population estimate",
		valueKind: "count",
		unit: "people",
		aggregation: { kind: "extensive", operation: "sum", available: true },
		sources: [
			{
				datasetId: "population",
				periods: ["2022"],
				sourceGeography: { type: "ward", boundaryYear: 2023 },
				coverage: {
					kind: "partial",
					countries,
					recordCount: records.length,
					note: "Published source records are available for England and Wales only; this endpoint does not infer Scottish or Northern Irish values.",
				},
			},
			{
				datasetId: "population-uk",
				periods: localAuthorityPeriods.map((period) => period.period),
				sourceGeography: { type: "localAuthority", boundaryYear: 2023 },
				observationArtifact: "population-local-authority-observations",
				coverage: {
					kind: "source-reported",
					countries: countriesFor(
						localAuthorityPeriods[0]?.records ?? [],
					),
					recordCount: localAuthorityPeriods[0]?.records.length ?? 0,
					note: "Published source records cover all four UK nations for every available period. Historic values remain keyed to the source's 2023 local-authority code vintage.",
				},
			},
			{
				datasetId: "population-constituency",
				periods: constituencyPeriods.map((period) => period.period),
				sourceGeography: { type: "constituency", boundaryYear: 2024 },
				observationArtifact: "population-constituency-observations",
				coverage: {
					kind: "partial",
					countries: countriesFor(
						constituencyPeriods[0]?.records ?? [],
					),
					recordCount: constituencyPeriods[0]?.records.length ?? 0,
					note: "Published by ONS for the constituencies first contested in July 2024, in England and Wales only. These are ONS's own estimates for each constituency, not ward estimates added up: wards do not nest within these constituencies, and the published ward lookup splits some wards between them without weights.",
				},
			},
			...national.map(({ source }) => source),
		],
		availability: {
			sourceExact: true,
			conversion: false,
			aggregation: true,
		},
		links: { data: "/v1/data/population" },
	};
	const wardPeriods = [{ period: "2022", records }];
	const observationsContent = JSON.stringify({
		schemaVersion: 1,
		measureId: seriesKey,
		sourceGeography: { type: "ward", boundaryYear: 2023 },
		periods: wardPeriods,
	});
	const localAuthorityObservationsContent = JSON.stringify({
		schemaVersion: 1,
		measureId: seriesKey,
		sourceGeography: { type: "localAuthority", boundaryYear: 2023 },
		periods: localAuthorityPeriods,
	});
	return {
		measure,
		wardObservations: {
			schemaVersion: 1,
			contentHash: sha256(observationsContent),
			measureId: seriesKey,
			sourceGeography: { type: "ward", boundaryYear: 2023 },
			periods: wardPeriods,
		},
		localAuthorityObservations: {
			schemaVersion: 1,
			contentHash: sha256(localAuthorityObservationsContent),
			measureId: seriesKey,
			sourceGeography: { type: "localAuthority", boundaryYear: 2023 },
			periods: localAuthorityPeriods,
		},
		constituencyObservations: {
			schemaVersion: 1,
			contentHash: sha256(constituencyContent),
			measureId: seriesKey,
			sourceGeography: { type: "constituency", boundaryYear: 2024 },
			periods: constituencyPeriods,
		},
		nationalObservations: national.map(({ datasetId, observations }) => ({
			datasetId,
			observations,
		})),
	};
};
