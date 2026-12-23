import type { SQLOutputValue } from "@uk-data-atlas/atlas-db";
import { openReadOnlyDatabase, type SqlReader } from "@uk-data-atlas/atlas-db";
import { sha256 } from "@uk-data-atlas/artifacts";
import {
	measureSeriesSourceKey,
	type MeasureSeriesIdentity,
} from "./measureDimensions.ts";
import {
	observationArtifactName,
	type DataCatalog,
	type SourceGeography,
} from "./dataCatalog.ts";

/**
 * Which statistics series an observation artifact is read from. The dataset,
 * measure and members name the series; `geography` takes every release of
 * it, since the statistics tables keep each record on the release its code
 * belongs to, where an artifact lists them all under one code year.
 */
export type StatisticsSelector = {
	datasetId: string;
	measure: string;
	/** Members fixed on each dimension the series carries. */
	dimensions: Record<string, string>;
	geography: string;
	/**
	 * Dimensions summed over, where the artifact is their total and the
	 * statistics tables hold only the parts: population is published by
	 * single year of age, and an area's population is their sum.
	 */
	sum?: string[];
	/**
	 * Releases whose areas the artifact lists. The statistics tables keep a
	 * census record for every code it was published for, where an artifact on
	 * a later code year lists only the codes that year still uses.
	 */
	areasIn?: string[];
	/**
	 * Read an area with no row as zero, where the measure's other series
	 * hold a row for it in the period: a party that stood no candidate in a
	 * contest polled no votes there.
	 */
	absentAsZero?: true;
	/**
	 * The code a row is served under, by the code it is stored under, and
	 * the publisher's code where the record names one: a local election ward
	 * moved onto a geometrically identical code keeps its published code as
	 * `sourceAreaCode`, and a house price compiled onto a redrawn ward's new
	 * code is served under the old code it was published for.
	 */
	servedCodes?: Record<string, { areaCode: string; sourceAreaCode?: string }>;
	/**
	 * Divide by another measure of the same dataset, in the same area and
	 * period, and multiply by `scale`: vote share is a party's votes over
	 * the valid votes, as a percentage.
	 */
	ratio?: {
		measure: string;
		dimensions?: Record<string, string>;
		scale: number;
		/**
		 * Scale the quotient rather than the numerator, as turnout is
		 * computed, so the floating point result is the published one.
		 */
		scaleQuotient?: true;
		/** Another dataset holding the denominator, such as land area. */
		datasetId?: string;
		/** The one period of the denominator used for every period. */
		period?: string;
		/**
		 * Divide the denominator by this first: land area is stored in
		 * hectares, and density is per square kilometre.
		 */
		denominatorDivisor?: number;
	};
	/**
	 * The status of every record, where the API computes the value rather
	 * than reading a published one: population density is `derived`.
	 */
	status?: "derived";
	/**
	 * Measures of the same dataset added to this one in each area and
	 * period: turnout counts valid votes and rejected ballots.
	 */
	plus?: string[];
	/**
	 * A measure of the same dataset holding the half-width of each value's
	 * confidence interval, as unemployment is published. The bounds are the
	 * value less and plus it, rounded to `digits` decimal places.
	 */
	halfWidth?: { measure: string; digits: number };
	/**
	 * Read a contest's text as the category of each record, instead of a
	 * series: the party that won each contest of the dataset's elections.
	 * `measure` and `dimensions` are then unused.
	 */
	contest?: "winner";
};

/**
 * A census table artifact, one row per area and a value per measure, read
 * from one series per column: each column's measure and members, on the
 * table's dataset and geography.
 */
export type StatisticsTableSelector = {
	kind: "measure-table";
	id: string;
	datasetId: string;
	geography: string;
	boundaryYear: number;
	/** The catalogue period the table is published for. */
	period: string;
	/** The catalogue measure each column serves, in column order. */
	measures: string[];
	columns: Array<{ measure: string; dimensions: Record<string, string> }>;
};

/**
 * Which artifacts are read from the statistics tables, and why each other
 * artifact is still read from the observation tables. Written by
 * `pnpm data:build --only statistics-read-path`, which moves an
 * artifact only when its rebuilt bytes are identical to the stored ones.
 */
export type StatisticsReadPath = {
	schemaVersion: 1;
	dataCatalogHash: string;
	statistics?: Record<string, StatisticsSelector | StatisticsTableSelector>;
	series?: Record<string, StatisticsSelector | StatisticsTableSelector>;
	observations: Record<string, string>;
};

export const indexStatisticsSeries = (
	catalog: DataCatalog,
	readPath: StatisticsReadPath,
	identityFor: (measureId: string) => MeasureSeriesIdentity | undefined,
): NonNullable<StatisticsReadPath["series"]> => {
	const indexed: NonNullable<StatisticsReadPath["series"]> = {};
	for (const measure of catalog.measures) {
		const identity = identityFor(measure.id);
		if (!identity)
			throw new Error(`Missing series identity for ${measure.id}.`);
		for (const source of measure.sources) {
			const name = observationArtifactName(measure.id, source);
			const selector = readPath.statistics?.[name];
			if (!selector)
				throw new Error(`Missing statistics selector for ${name}.`);
			const key = measureSeriesSourceKey(identity, source);
			if (key in indexed)
				throw new Error(`Duplicate statistics series source: ${key}.`);
			indexed[key] = selector;
		}
	}
	return indexed;
};

/** What the catalogue says about the artifact being rebuilt. */
export type StatisticsArtifact = {
	/** The public measure id the artifact is published under. */
	measureId: string;
	sourceGeography: SourceGeography;
	/** The catalogue's periods for the source, in its order. */
	periods: string[];
};

type ObservationFields = {
	code: string;
	/** Set where the record is a category rather than a value. */
	category?: string;
	value: number | null;
	lower: number | null;
	upper: number | null;
	status: string;
};

type Row = ObservationFields & { period: string };

/** The ids of every series of a measure, whatever members they carry. */
const measureSeriesIds = (
	database: SqlReader,
	selector: Pick<StatisticsSelector, "datasetId" | "measure" | "geography">,
) =>
	database
		.prepare(
			"SELECT s.id FROM series s JOIN dataset d ON d.id = s.dataset_id JOIN measure m ON m.id = s.measure_id JOIN area_release r ON r.id = s.release_id WHERE d.slug = ? AND m.slug = ? AND r.geography = ? AND s.method = 'published' ORDER BY s.id",
		)
		.all(selector.datasetId, selector.measure, selector.geography)
		.map((row) => Number(row.id));

/** The ids of the series a selector names. */
export const selectedStatisticsSeries = (
	database: SqlReader,
	selector: Pick<
		StatisticsSelector,
		"datasetId" | "measure" | "dimensions" | "geography" | "sum"
	>,
) => {
	const series = measureSeriesIds(database, selector);
	const members = database.prepare(
		"SELECT d.slug AS dimension, m.code FROM series_member sm JOIN dimension d ON d.id = sm.dimension_id JOIN dimension_member m ON m.id = sm.member_id WHERE sm.series_id = ?",
	);
	const summed = new Set(selector.sum ?? []);
	return series.filter((id) => {
		const held = new Map(
			members
				.all(id)
				.map((row) => [String(row.dimension), String(row.code)]),
		);
		for (const [dimension, code] of Object.entries(selector.dimensions))
			if (held.get(dimension) !== code) return false;
		for (const dimension of held.keys())
			if (!(dimension in selector.dimensions) && !summed.has(dimension))
				return false;
		return true;
	});
};

const readRows = (
	database: SqlReader,
	sql: string,
	seriesId: number,
	areaCodes: readonly string[] = [],
) => {
	const statement = database.prepare(sql);
	statement.setReturnArrays(true);
	return statement.all(
		seriesId,
		...areaCodes,
	) as unknown as SQLOutputValue[][];
};

const rowsOf = (database: SqlReader, seriesId: number) =>
	readRows(
		database,
		"SELECT a.code, p.label AS period, o.value, o.lower, o.upper, st.slug AS status FROM observation o JOIN area_version v ON v.id = o.area_version_id JOIN area a ON a.id = v.area_id JOIN period p ON p.id = o.period_id JOIN status st ON st.id = o.status_id WHERE o.series_id = ?",
		seriesId,
	);

const decodeObservation = (
	row: Record<string, SQLOutputValue>,
): ObservationFields => ({
	code: String(row.code),
	value: row.value === null ? null : Number(row.value),
	lower: row.lower === null ? null : Number(row.lower),
	upper: row.upper === null ? null : Number(row.upper),
	status: String(row.status),
});

const storedPeriods = (database: SqlReader, id: number) =>
	database
		.prepare(
			"SELECT p.id, p.label, c.areas FROM series_coverage c JOIN period p ON p.id = c.period_id WHERE c.series_id = ?",
		)
		.all(id);

/**
 * The statistics period a catalogue period is stored as: the same label, or
 * the one label that extends it, such as `2021-census` for `2021` or an
 * election's date for its year.
 */
export const statisticsPeriod = (period: string, held: Set<string>) => {
	if (held.has(period)) return period;
	const extended = [...held].filter((label) =>
		label.startsWith(`${period}-`),
	);
	return extended.length === 1 ? extended[0] : undefined;
};

/** A contest column of a dataset's elections, by polling day and area code. */
const contestRows = (
	database: SqlReader,
	selector: StatisticsSelector,
	column: "winner",
) => {
	const byPeriod = new Map<string, Map<string, Row>>();
	for (const row of database
		.prepare(
			`SELECT area_code AS code, polling_day AS date, ${column} AS category FROM v_contest WHERE dataset = ? AND geography = ? AND ${column} IS NOT NULL`,
		)
		.all(selector.datasetId, selector.geography)) {
		const period = String(row.date);
		let records = byPeriod.get(period);
		if (!records) byPeriod.set(period, (records = new Map()));
		records.set(String(row.code), {
			code: String(row.code),
			period,
			category: String(row.category),
			value: null,
			lower: null,
			upper: null,
			status: "observed",
		});
	}
	return byPeriod;
};

/**
 * The rows of the series a selector names, by period and area code. Parts of
 * a summed dimension are added; `any` takes every series of the measure and
 * keeps one row per area, for the set of areas the measure covers.
 */
const periodRows = (
	database: SqlReader,
	selector: Pick<
		StatisticsSelector,
		"datasetId" | "measure" | "dimensions" | "geography" | "sum"
	>,
	artifact: StatisticsArtifact,
	any = false,
	areaCodes?: readonly string[],
) => {
	const series = any
		? measureSeriesIds(database, selector)
		: selectedStatisticsSeries(database, selector);
	if (series.length === 0)
		throw new Error(
			`No statistics series matches ${artifact.measureId} on ${selector.geography}.`,
		);
	const byPeriod = new Map<string, Map<string, Row>>();
	for (const id of series) {
		if (areaCodes !== undefined) {
			// Resolve a catalogue period against the whole series, even
			// when this area has no row in the exact or extended period.
			for (const row of storedPeriods(database, id)) {
				const label = String(row.label);
				if (!byPeriod.has(label)) byPeriod.set(label, new Map());
			}
		}
		const rows =
			areaCodes === undefined
				? rowsOf(database, id)
				: readRows(
						database,
						`SELECT a.code, p.label AS period, o.value, o.lower, o.upper, st.slug AS status
				FROM area a CROSS JOIN area_version v ON v.area_id = a.id
				CROSS JOIN observation o ON o.area_version_id = v.id AND o.series_id = ?
				JOIN period p ON p.id = o.period_id JOIN status st ON st.id = o.status_id
				WHERE a.code IN (${areaCodes.map(() => "?").join(", ")})`,
						id,
						areaCodes,
					);
		for (const [
			codeValue,
			periodValue,
			value,
			lower,
			upper,
			status,
		] of rows) {
			const code = String(codeValue);
			const period = String(periodValue);
			let records = byPeriod.get(period);
			if (!records) byPeriod.set(period, (records = new Map()));
			const held = records.get(code);
			if (!held) {
				records.set(code, {
					code,
					period,
					value: value === null ? null : Number(value),
					lower: lower === null ? null : Number(lower),
					upper: upper === null ? null : Number(upper),
					status: String(status),
				});
				continue;
			}
			if (any) continue;
			if (!selector.sum?.length)
				throw new Error(
					`${code} has two ${artifact.measureId} values for ${period} in the statistics tables.`,
				);
			if (value === null || held.value === null)
				throw new Error(
					`${code} has a part with no value for ${period}, so ${artifact.measureId} cannot be summed.`,
				);
			held.value += Number(value);
		}
	}
	return byPeriod;
};

/** The codes a geography's releases list, of those asked about. */
const releaseAreaCodes = (
	database: SqlReader,
	geography: string,
	releases: readonly string[],
	areaCodes?: readonly string[],
) => {
	const statement = database.prepare(
		`SELECT a.code FROM area_version v JOIN area a ON a.id = v.area_id JOIN area_release r ON r.id = v.release_id WHERE r.geography = ? AND r.release = ?${areaCodes === undefined ? "" : ` AND a.code IN (${areaCodes.map(() => "?").join(", ")})`}`,
	);
	return new Set(
		releases.flatMap((release) =>
			statement
				.all(geography, release, ...(areaCodes ?? []))
				.map((row) => String(row.code)),
		),
	);
};

/**
 * An observation artifact rebuilt from the statistics tables, as the text
 * the data catalogue build stores it as: periods in the catalogue's order,
 * records in area code order, and the content hash of the rest.
 */
export function rebuildStatisticsObservationText(
	database: SqlReader,
	selector: StatisticsSelector | StatisticsTableSelector,
	artifact: StatisticsArtifact,
): string {
	if ("kind" in selector) return rebuildTableText(database, selector);
	const periods = rebuildStatisticsPeriods(database, selector, artifact);
	const sourceGeography = {
		type: artifact.sourceGeography.type,
		boundaryYear: artifact.sourceGeography.boundaryYear,
	};
	const content = JSON.stringify({
		schemaVersion: 1,
		measureId: artifact.measureId,
		sourceGeography,
		periods,
	});
	// Keep the published key order while serializing the observation rows once.
	const afterVersion = content.indexOf(",");
	return `${content.slice(0, afterVersion)},"contentHash":"${sha256(content)}"${content.slice(afterVersion)}\n`;
}

/**
 * The periods of an observation artifact, each with its records in served
 * code order, read from the statistics tables a selector names.
 */
export function rebuildStatisticsPeriods(
	database: SqlReader,
	selector: StatisticsSelector,
	artifact: StatisticsArtifact,
	areaCodes?: readonly string[],
) {
	const byPeriod = selector.contest
		? contestRows(database, selector, selector.contest)
		: periodRows(database, selector, artifact, false, areaCodes);
	for (const measure of selector.plus ?? []) {
		const added = periodRows(
			database,
			{ ...selector, measure, dimensions: {}, sum: undefined },
			artifact,
			false,
			areaCodes,
		);
		for (const [period, records] of byPeriod)
			for (const row of records.values()) {
				const value = added.get(period)?.get(row.code)?.value;
				if (row.value === null || value === undefined || value === null)
					throw new Error(
						`${row.code} has no ${measure} to add to ${artifact.measureId} for ${period}.`,
					);
				row.value += value;
			}
	}
	if (selector.absentAsZero) {
		const contests = periodRows(
			database,
			{ ...selector, dimensions: {}, sum: undefined },
			artifact,
			true,
			areaCodes,
		);
		for (const [period, held] of contests) {
			let records = byPeriod.get(period);
			if (!records) byPeriod.set(period, (records = new Map()));
			for (const code of held.keys())
				if (!records.has(code))
					records.set(code, {
						code,
						period,
						value: 0,
						lower: null,
						upper: null,
						status: "observed",
					});
		}
	}
	if (selector.ratio) {
		const denominators = periodRows(
			database,
			{
				datasetId: selector.ratio.datasetId ?? selector.datasetId,
				measure: selector.ratio.measure,
				dimensions: selector.ratio.dimensions ?? {},
				geography: selector.geography,
			},
			artifact,
			false,
			areaCodes,
		);
		const {
			scale,
			scaleQuotient,
			period: fixed,
			denominatorDivisor,
		} = selector.ratio;
		for (const [period, records] of byPeriod)
			for (const row of records.values()) {
				const stored = denominators
					.get(fixed ?? period)
					?.get(row.code)?.value;
				const denominator =
					stored == null || denominatorDivisor === undefined
						? stored
						: stored / denominatorDivisor;
				if (row.value === null || !denominator || denominator <= 0)
					throw new Error(
						`${row.code} has no ${selector.ratio.measure} to divide ${artifact.measureId} by for ${period}.`,
					);
				row.value = scaleQuotient
					? (row.value / denominator) * scale
					: (scale * row.value) / denominator;
				row.lower = row.upper = null;
			}
	}
	if (selector.halfWidth) {
		const { measure, digits } = selector.halfWidth;
		const widths = periodRows(
			database,
			{ ...selector, measure, dimensions: {}, sum: undefined },
			artifact,
			false,
			areaCodes,
		);
		const round = (value: number) => Number(value.toFixed(digits));
		for (const [period, records] of byPeriod)
			for (const row of records.values()) {
				const width = widths.get(period)?.get(row.code)?.value;
				if (row.value === null || width === undefined || width === null)
					continue;
				row.lower = round(row.value - width);
				row.upper = round(row.value + width);
			}
	}
	if (selector.status)
		for (const records of byPeriod.values())
			for (const row of records.values()) row.status = selector.status;
	if (selector.areasIn) {
		const listed = releaseAreaCodes(
			database,
			selector.geography,
			selector.areasIn,
			areaCodes,
		);
		for (const records of byPeriod.values())
			for (const code of records.keys())
				if (!listed.has(code)) records.delete(code);
	}
	const heldPeriods = new Set(byPeriod.keys());
	const periods = artifact.periods.map((period) => {
		const label = statisticsPeriod(period, heldPeriods);
		const records = Array.from(
			label ? byPeriod.get(label)!.values() : [],
			(row) => {
				const served = selector.servedCodes?.[row.code];
				return servedRecord(
					row,
					served?.areaCode ?? row.code,
					served?.sourceAreaCode,
				);
			},
		).sort((left, right) =>
			left.areaCode < right.areaCode
				? -1
				: left.areaCode > right.areaCode
					? 1
					: 0,
		);
		return { period, records };
	});
	return periods;
}

const servedRecord = (
	row: ObservationFields,
	areaCode: string,
	sourceAreaCode?: string,
) => ({
	areaCode,
	...(sourceAreaCode === undefined ? {} : { sourceAreaCode }),
	...(row.category === undefined
		? { value: row.value }
		: { category: row.category }),
	status: row.status,
	...(row.lower === null || row.upper === null
		? {}
		: {
				confidenceInterval: { lower: row.lower, upper: row.upper },
			}),
});

/** The column's values are the table view's observed numeric records. */
export const statisticsTableColumn = (
	table: StatisticsTableSelector,
	measureId: string,
): StatisticsSelector | undefined => {
	const column = table.columns[table.measures.indexOf(measureId)];
	return (
		column && {
			...column,
			datasetId: table.datasetId,
			geography: table.geography,
		}
	);
};

/** A binary-ordered range of one published series, read through the area index. */
export function readStatisticsPage(
	database: SqlReader,
	selector: StatisticsSelector,
	period: string,
	from: string | undefined,
	limit: number,
	tableColumn: boolean,
) {
	if (
		selector.sum?.length ||
		selector.areasIn ||
		selector.ratio ||
		selector.plus?.length ||
		selector.halfWidth ||
		selector.contest ||
		selector.servedCodes ||
		selector.absentAsZero
	)
		return undefined;
	const ids = selectedStatisticsSeries(database, selector);
	if (ids.length !== 1) return undefined;
	const id = ids[0]!;
	const periods = storedPeriods(database, id);
	const label = statisticsPeriod(
		period,
		new Set(periods.map((row) => String(row.label))),
	);
	if (label === undefined) return [];
	const stored = periods.find((row) => row.label === label)!;
	// For small partitions an area-code scan can visit far more unrelated
	// areas than it returns. Let those requests use the cached artifact.
	if (Number(stored.areas) < 1_000) return undefined;
	const rows = database
		.prepare(
			`SELECT a.code, o.value, o.lower, o.upper, st.slug AS status
		FROM area a CROSS JOIN area_version v ON v.area_id = a.id
		CROSS JOIN observation o ON o.area_version_id = v.id AND o.series_id = ? AND o.period_id = ?
		JOIN status st ON st.id = o.status_id
		WHERE a.code >= ?${tableColumn ? " AND o.value IS NOT NULL" : ""}
		ORDER BY a.code LIMIT ?`,
		)
		.all(id, Number(stored.id), from ?? "", limit);
	return rows
		.map(decodeObservation)
		.map((row) =>
			tableColumn
				? { areaCode: row.code, value: row.value, status: "observed" }
				: servedRecord(
						{ ...row, status: selector.status ?? row.status },
						row.code,
					),
		);
}

/** The areas one source has a record for in a period, without the records. */
export type ObservedAreas = {
	/** The same for any two reads that list the same areas. */
	key: string;
	codes(): string[];
};

/**
 * The areas an artifact lists for a period, from the statistics tables alone.
 * The areas are named by a hash of their stored ids, so a caller that has
 * already seen the set need not look up its codes.
 */
export function readObservedAreas(
	path: string,
	selector: StatisticsSelector,
	period: string,
	tableColumn: boolean,
): ObservedAreas | undefined {
	if (selector.contest) return undefined;
	const versions = new Set<number>();
	const database = openReadOnlyDatabase(path);
	try {
		// An area absent from a series read as zero is listed where any other
		// series of the measure has it.
		const ids = selector.absentAsZero
			? measureSeriesIds(database, selector)
			: selectedStatisticsSeries(database, selector);
		if (ids.length === 0) return undefined;
		const periods = ids.map((id) => storedPeriods(database, id));
		const label = statisticsPeriod(
			period,
			new Set(periods.flat().map((row) => String(row.label))),
		);
		const statement = database.prepare(
			`SELECT area_version_id FROM observation WHERE series_id = ? AND period_id = ?${tableColumn ? " AND value IS NOT NULL" : ""}`,
		);
		statement.setReturnArrays(true);
		for (const [index, id] of ids.entries()) {
			const held = periods[index]!.find((row) => row.label === label);
			if (!held) continue;
			for (const [version] of statement.all(
				id,
				Number(held.id),
			) as unknown as number[][])
				versions.add(version!);
		}
	} finally {
		database.release();
	}
	const listed = [...versions].sort((left, right) => left - right);
	const { areasIn, servedCodes, geography } = selector;
	return {
		key: sha256(
			JSON.stringify([
				areasIn && [geography, areasIn],
				servedCodes,
				listed,
			]),
		),
		codes() {
			const connection = openReadOnlyDatabase(path);
			try {
				const codeOf = connection.prepare(
					"SELECT a.code FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.id = ?",
				);
				const kept =
					areasIn && releaseAreaCodes(connection, geography, areasIn);
				return listed.flatMap((version) => {
					const code = String(codeOf.get(version)!.code);
					if (kept && !kept.has(code)) return [];
					return [servedCodes?.[code]?.areaCode ?? code];
				});
			} finally {
				connection.release();
			}
		},
	};
}

/**
 * A census table rebuilt from its columns' series, as the data catalogue
 * build stores it: rows in area code order, null where a column has no row,
 * and the content hash of the rest.
 */
function rebuildTableText(
	database: SqlReader,
	selector: StatisticsTableSelector,
): string {
	const sourceGeography = {
		type: selector.geography,
		boundaryYear: selector.boundaryYear,
	};
	const tableRows = (includeCodes: boolean) => {
		const statement = database.prepare(
			`SELECT o.area_version_id, p.label, o.value${includeCodes ? ", a.code" : ""}
			FROM observation o
			${includeCodes ? "JOIN area_version v ON v.id = o.area_version_id JOIN area a ON a.id = v.area_id" : ""}
			JOIN period p ON p.id = o.period_id
			JOIN status st ON st.id = o.status_id WHERE o.series_id = ?`,
		);
		statement.setReturnArrays(true);
		return statement;
	};
	const observations = tableRows(false);
	const observationsWithCodes = tableRows(true);
	const areaCode = database.prepare(
		"SELECT a.code FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.id = ?",
	);
	// A wide table's columns usually have the same areas. Look up each code
	// once, and keep only the numeric cells that the table can publish.
	const codesByVersion = new Map<number, string | undefined>();
	const columns = selector.columns.map(({ measure, dimensions }) => {
		const series = selectedStatisticsSeries(database, {
			datasetId: selector.datasetId,
			measure,
			dimensions,
			geography: selector.geography,
		});
		if (series.length === 0)
			throw new Error(
				`No statistics series matches ${selector.id} on ${selector.geography}.`,
			);
		const byPeriod = new Map<string, Map<string, number | null>>();
		for (const id of series) {
			const statement = codesByVersion.size
				? observations
				: observationsWithCodes;
			const rows = statement.all(id) as unknown as readonly [
				number,
				string,
				number | null,
				string?,
			][];
			for (const [version, period, value, joinedCode] of rows) {
				let code = codesByVersion.get(version);
				if (code === undefined && !codesByVersion.has(version)) {
					if (joinedCode !== undefined) code = String(joinedCode);
					else {
						const area = areaCode.get(version);
						code = area && String(area.code);
					}
					if (codesByVersion.size < 65_536)
						codesByVersion.set(version, code);
				}
				if (code === undefined) continue;
				let records = byPeriod.get(period);
				if (!records) byPeriod.set(period, (records = new Map()));
				if (records.has(code))
					throw new Error(
						`${code} has two ${selector.id} values for ${period} in the statistics tables.`,
					);
				records.set(code, value === null ? null : Number(value));
			}
		}
		const label = statisticsPeriod(
			selector.period,
			new Set(byPeriod.keys()),
		);
		return label ? byPeriod.get(label)! : new Map<string, number | null>();
	});
	const codes = [
		...new Set(columns.flatMap((rows) => [...rows.keys()])),
	].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
	const content = JSON.stringify({
		schemaVersion: 1,
		kind: "measure-table",
		id: selector.id,
		datasetId: selector.datasetId,
		sourceGeography,
		period: selector.period,
		measures: selector.measures,
		records: codes.map((code) => [
			code,
			...columns.map((rows) => rows.get(code) ?? null),
		]),
	});
	return `${content.slice(0, -1)},"contentHash":"${sha256(content)}"}\n`;
}

/** Rebuild one artifact, opening the database for the read. */
export function readStatisticsObservationText(
	path: string,
	selector: StatisticsSelector | StatisticsTableSelector,
	artifact: StatisticsArtifact,
): string {
	const database = openReadOnlyDatabase(path);
	try {
		return rebuildStatisticsObservationText(database, selector, artifact);
	} finally {
		database.release();
	}
}
