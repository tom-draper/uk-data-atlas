import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { SqliteTable } from "@uk-data-atlas/artifacts";

import {
	AREA_RELATIONSHIPS,
	STATUSES,
	CONTEST_COLUMNS,
	CANDIDACY_COLUMNS,
} from "@uk-data-atlas/measures";
import type { StatisticsInput } from "@uk-data-atlas/measures";
import {
	DATASET_HOME_MODULE_IDS,
	MEASURE_UNITS,
	MEASURE_UNIVERSES,
	measureSemantics,
	isDatasetTopic,
	moduleOfDataset,
} from "@uk-data-atlas/datasets";
import { IdRegistries } from "../ids/idRegistries.ts";
import { createStatisticsAreaLookup } from "./statisticsAreaLookup.ts";
import { collectParties } from "./statisticsParties.ts";
import { registerStatistics, sourceKey } from "./statisticsRegistry.ts";
import { validateMeasureSemantics } from "./validateMeasureSemantics.ts";

/** Bound rows without holding more than one batch at a time. */
function observationBatch(
	database: DatabaseSync,
	columns: string,
	width: number,
) {
	const parameters: SQLInputValue[] = [];
	const batchSize = 120;
	const row = `(${Array(width).fill("?").join(", ")})`;
	const prepare = (count: number) =>
		database.prepare(
			`INSERT INTO observation (${columns}) VALUES ${Array(count).fill(row).join(", ")}`,
		);
	const statement = prepare(batchSize);
	return {
		parameters,
		flushFull() {
			if (parameters.length === batchSize * width) {
				statement.run(...parameters);
				parameters.length = 0;
			}
		},
		finish() {
			if (parameters.length)
				prepare(parameters.length / width).run(...parameters);
		},
	};
}

const unitId = (label: string): number => {
	const unit = MEASURE_UNITS.find((item) => item.label === label);
	if (!unit) throw new Error(`Unknown measure unit: ${label}`);
	return unit.id;
};

/** Every id the `dataset.module` column accepts: themes, foundation parts and split modules that hold datasets. */
const MODULE_IDS: readonly string[] = DATASET_HOME_MODULE_IDS;

/** The module a dataset is stored under: its topic's theme, or the split module that holds it. */
const moduleOf = ({ slug, topic }: { slug: string; topic: string }) => {
	if (!isDatasetTopic(topic))
		throw new Error(`Unknown dataset topic ${topic} for ${slug}`);
	return moduleOfDataset({ id: slug, topic });
};

/** The contest columns stored as the publisher's text. */
const CONTEST_TEXT_COLUMNS = CONTEST_COLUMNS.filter(
	(column) =>
		column !== "region" &&
		column !== "country" &&
		column !== "first_party" &&
		column !== "second_party" &&
		column !== "winner",
);

/**
 * `ids` gives every source, dataset, measure, series and the rest the id it
 * was first given. The default numbers them in the order they are declared.
 */
export function statisticsTables(
	inputs: readonly StatisticsInput[],
	ids: IdRegistries = IdRegistries.memory(),
	outputs: ReadonlyMap<
		string,
		{
			type: string;
			sha256: string;
			bytes: number;
			payloadId: string | null;
		}
	> = new Map(),
): Record<string, SqliteTable> {
	const { releasePosition, area, areaAt, areaIndex, namedArea } =
		createStatisticsAreaLookup();
	const periodId = (
		database: DatabaseSync,
		dataset: string,
		label: string,
	) => {
		const row = database
			.prepare("SELECT id FROM period WHERE label = ?")
			.get(label);
		if (!row)
			throw new Error(
				`Dataset ${dataset} relates areas for period ${label}, which it has no observation in`,
			);
		return Number(row.id);
	};

	// Resolve observations against exactly the release written with their series.
	const seriesReleases = new Map<number, number>();
	let prepared: ReturnType<typeof registerStatistics> | undefined;
	/** Datasets and their registries, built once the area tables exist. */
	const prepare = (database: DatabaseSync) => {
		if (!prepared) {
			const index = areaIndex(database);
			prepared = registerStatistics(
				inputs.map((input) =>
					typeof input === "function" ? input(index) : input,
				),
				ids,
			);
		}
		return prepared;
	};
	/** A contest is an election's contest in one area of one release. */
	const contestId = (
		dataset: string,
		election: string,
		release: { geography: string; id: string },
		code: string,
	) =>
		ids.contest.assign(
			dataset,
			election,
			release.geography,
			release.id,
			code,
		);
	let collected: ReturnType<typeof collectParties> | undefined;
	const parties = (database: DatabaseSync) =>
		(collected ??= collectParties(prepare(database).datasets, ids.party));
	const statusIds = new Map<string, number>(
		STATUSES.map(([slug], index) => [slug, index + 1]),
	);
	/** Rows of one table, from the prepared registries. */
	const rows = (
		build: (
			state: ReturnType<typeof registerStatistics>,
			database: DatabaseSync,
		) => Iterable<SQLInputValue[]>,
	) =>
		function* (database: DatabaseSync): Generator<SQLInputValue[]> {
			yield* build(prepare(database), database);
		};

	return {
		source: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"publisher TEXT NOT NULL",
				"url TEXT",
				"licence TEXT NOT NULL",
				"licence_url TEXT",
				"citation TEXT",
			],
			key: ["id"],
			rows: rows(({ sources }) =>
				sources.entries.map(({ id, item: source }) => [
					id,
					source.publisher,
					source.url ?? null,
					source.licence,
					source.licenceUrl ?? null,
					source.citation ?? null,
				]),
			),
		},
		dataset: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				`module TEXT NOT NULL CHECK (module IN (${MODULE_IDS.map((module) => `'${module}'`).join(",")}))`,
				"title TEXT NOT NULL",
				"description TEXT NOT NULL",
				"source_id INTEGER NOT NULL REFERENCES source(id)",
				"released TEXT",
			],
			key: ["id"],
			rows: rows(({ datasets, datasetIds, sources }) =>
				datasets.map((dataset, index) => [
					datasetIds[index]!,
					dataset.slug,
					moduleOf(dataset),
					dataset.title,
					dataset.description,
					sources.id(sourceKey(dataset.source), dataset.slug),
					dataset.released ?? null,
				]),
			),
		},
		/**
		 * What the build holds about each dataset's compiled output: the
		 * hash of the data its rows come from, and the type, hash and size of the compiled
		 * document. Keyed by slug because the build file has no foreign keys
		 * into the database.
		 */
		dataset_build: {
			build: true,
			strict: true,
			columns: [
				"slug TEXT NOT NULL",
				"fingerprint TEXT NOT NULL",
				"compiled_type TEXT UNIQUE",
				"compiled_sha256 TEXT",
				"compiled_bytes INTEGER",
				"payload_id TEXT",
			],
			key: ["slug"],
			constraints: [
				"CHECK ((compiled_type IS NULL AND compiled_sha256 IS NULL AND compiled_bytes IS NULL AND payload_id IS NULL) OR (compiled_type IS NOT NULL AND compiled_sha256 IS NOT NULL AND compiled_bytes IS NOT NULL))",
			],
			rows: rows(({ datasets }) => {
				const slugs = new Set(datasets.map((dataset) => dataset.slug));
				for (const output of outputs.keys())
					if (!slugs.has(output))
						throw new Error(
							`Compiled dataset ${output} has no dataset row`,
						);
				return datasets.map((dataset) => [
					dataset.slug,
					dataset.fingerprint,
					outputs.get(dataset.slug)?.type ?? null,
					outputs.get(dataset.slug)?.sha256 ?? null,
					outputs.get(dataset.slug)?.bytes ?? null,
					outputs.get(dataset.slug)?.payloadId ?? null,
				]);
			}),
		},
		unit: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				"label TEXT NOT NULL",
				"kind TEXT NOT NULL CHECK (kind IN ('count','currency','percent','per_n','ratio','duration','index','other'))",
				"scale REAL NOT NULL CHECK (scale > 0)",
				"currency TEXT",
				"symbol TEXT",
			],
			key: ["id"],
			rows: MEASURE_UNITS.map((unit) => [
				unit.id,
				unit.slug,
				unit.label,
				unit.kind,
				unit.scale,
				unit.currency,
				unit.symbol,
			]),
		},
		dimension: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				"label TEXT NOT NULL",
			],
			key: ["id"],
			rows: rows(({ dimensions }) =>
				dimensions.entries.map(({ id, item: dimension }) => [
					id,
					dimension.slug,
					dimension.label,
				]),
			),
		},
		universe: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				"label TEXT NOT NULL",
			],
			key: ["id"],
			rows: MEASURE_UNIVERSES.map(([id, slug, label]) => [
				id,
				slug,
				label,
			]),
		},
		measure: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				"label TEXT NOT NULL",
				"description TEXT NOT NULL",
				"unit_id INTEGER NOT NULL REFERENCES unit(id)",
				"statistic TEXT NOT NULL CHECK (statistic IN ('count','total','mean','median','quantile','rate','share','index','rank','category','ratio','difference','interval','by-dimension'))",
				"statistic_dimension_id INTEGER REFERENCES dimension(id)",
				"universe_id INTEGER NOT NULL REFERENCES universe(id)",
				"aggregation TEXT NOT NULL CHECK (aggregation IN ('sum','ratio','weighted_mean','none'))",
				"numerator_id INTEGER REFERENCES measure(id)",
				"denominator_id INTEGER REFERENCES measure(id)",
				"weight_id INTEGER REFERENCES measure(id)",
			],
			key: ["id"],
			constraints: [
				"CHECK ((statistic = 'by-dimension') = (statistic_dimension_id IS NOT NULL))",
				"CHECK ((aggregation = 'ratio') = (numerator_id IS NOT NULL AND denominator_id IS NOT NULL))",
				"CHECK (weight_id IS NULL OR aggregation = 'weighted_mean')",
			],
			rows: rows(({ measures, dimensions }) =>
				measures.entries.map(({ id, item: measure }) => {
					validateMeasureSemantics(measure);
					const semantics = measureSemantics(measure);
					return [
						id,
						measure.slug,
						measure.label,
						measure.description,
						unitId(measure.unit),
						semantics.statistic,
						semantics.statisticDimension
							? dimensions.id(
									semantics.statisticDimension,
									measure.slug,
								)
							: null,
						semantics.universeId,
						measure.aggregation,
						measure.numerator === undefined
							? null
							: measures.id(measure.numerator, measure.slug),
						measure.denominator === undefined
							? null
							: measures.id(measure.denominator, measure.slug),
						measure.weight === undefined
							? null
							: measures.id(measure.weight, measure.slug),
					];
				}),
			),
		},
		dimension_member: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"dimension_id INTEGER NOT NULL REFERENCES dimension(id)",
				"code TEXT NOT NULL",
				"label TEXT NOT NULL",
				"parent_id INTEGER REFERENCES dimension_member(id)",
				"position INTEGER NOT NULL",
			],
			key: ["id"],
			constraints: ["UNIQUE (dimension_id, code)"],
			rows: rows(({ members }) =>
				members.entries.map(({ id, item: member }) => [
					id,
					member.dimension,
					member.code,
					member.label,
					member.parent,
					member.position,
				]),
			),
		},
		period: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"label TEXT NOT NULL UNIQUE",
				"kind TEXT NOT NULL CHECK (kind IN ('year','financial_year','academic_year','quarter','month','date','range'))",
				"start_date TEXT NOT NULL",
				"end_date TEXT NOT NULL",
			],
			key: ["id"],
			constraints: ["CHECK (start_date <= end_date)"],
			rows: rows(({ periods }) =>
				periods.entries.map(({ id, item: period }) => [
					id,
					period.label,
					period.kind,
					period.start,
					period.end,
				]),
			),
		},
		status: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"slug TEXT NOT NULL UNIQUE",
				"label TEXT NOT NULL",
			],
			key: ["id"],
			rows: STATUSES.map(([slug, label], index) => [
				index + 1,
				slug,
				label,
			]),
		},
		series: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				"measure_id INTEGER NOT NULL REFERENCES measure(id)",
				"release_id INTEGER NOT NULL REFERENCES area_release(id)",
				"method TEXT NOT NULL CHECK (method IN ('published','converted','aggregated','derived','modelled'))",
				"derived_from_id INTEGER REFERENCES series(id)",
				"key TEXT NOT NULL UNIQUE",
			],
			key: ["id"],
			constraints: [
				"CHECK ((method = 'published') = (derived_from_id IS NULL))",
			],
			indexes: [
				{
					name: "series_dataset",
					columns: ["dataset_id", "measure_id"],
				},
			],
			views: {
				v_series: `
SELECT s.id AS series_id, s.key, d.slug AS dataset, m.slug AS measure, mu.label AS unit,
  (SELECT group_concat(dim.slug || '=' || dm.code, '; ')
   FROM series_member sm JOIN dimension dim ON dim.id = sm.dimension_id
   JOIN dimension_member dm ON dm.id = sm.member_id
   WHERE sm.series_id = s.id) AS members,
  r.geography, r.release AS release, s.method, df.key AS derived_from
FROM series s
JOIN dataset d ON d.id = s.dataset_id
JOIN measure m ON m.id = s.measure_id
JOIN unit mu ON mu.id = m.unit_id
JOIN area_release r ON r.id = s.release_id
LEFT JOIN series df ON df.id = s.derived_from_id`,
			},
			rows: rows(function* (
				{ seriesRows, seriesIds, measures },
				database,
			) {
				for (const row of seriesRows) {
					const seriesOf = seriesIds[row.datasetIndex]!;
					const release = releasePosition(
						database,
						row.series.release,
					);
					seriesReleases.set(row.id, release);
					yield [
						row.id,
						row.dataset,
						measures.id(row.series.measure, row.key),
						release,
						row.series.method ?? "published",
						row.series.derivedFrom === undefined
							? null
							: seriesOf[row.series.derivedFrom]!,
						row.key,
					];
				}
			}),
		},
		series_member: {
			strict: true,
			columns: [
				"series_id INTEGER NOT NULL REFERENCES series(id)",
				"dimension_id INTEGER NOT NULL REFERENCES dimension(id)",
				"member_id INTEGER NOT NULL REFERENCES dimension_member(id)",
			],
			key: ["series_id", "dimension_id"],
			indexes: [
				{
					name: "series_member_member",
					columns: ["member_id", "series_id"],
				},
			],
			rows: rows(({ seriesRows, dimensions, members }) =>
				seriesRows.flatMap((row) =>
					Object.entries(row.series.members ?? {}).map(
						([dimension, member]) => [
							row.id,
							dimensions.id(dimension, row.key),
							members.id(`${dimension}\0${member}`, row.key),
						],
					),
				),
			),
		},
		dataset_area_name: {
			strict: true,
			columns: [
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				"area_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"name TEXT NOT NULL",
			],
			key: ["dataset_id", "area_version_id"],
			rows: rows(function* ({ datasets, datasetIds }, database) {
				for (const [index, dataset] of datasets.entries()) {
					const seen = new Set<number>();
					for (const {
						release,
						code,
						name,
					} of dataset.areaNames?.() ?? []) {
						const found = area(
							database,
							dataset.slug,
							release,
							code,
						);
						if (seen.has(found.id))
							throw new Error(
								`Duplicate area name ${code} for dataset ${dataset.slug}`,
							);
						seen.add(found.id);
						if (found.name !== name)
							yield [datasetIds[index]!, found.id, name];
					}
				}
			}),
		},
		dataset_area_key: {
			strict: true,
			columns: [
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				"area_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"key TEXT NOT NULL",
			],
			key: ["dataset_id", "area_version_id"],
			rows: rows(function* ({ datasets, datasetIds }, database) {
				for (const [index, dataset] of datasets.entries())
					for (const { release, code, key } of dataset.areaKeys?.() ??
						[])
						yield [
							datasetIds[index]!,
							area(database, dataset.slug, release, code).id,
							key,
						];
			}),
		},
		area_identifier: {
			strict: true,
			columns: [
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				"area_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"scheme TEXT NOT NULL",
				"identifier TEXT NOT NULL",
			],
			key: ["dataset_id", "area_version_id"],
			indexes: [
				{
					name: "area_identifier_lookup",
					columns: ["scheme", "identifier"],
				},
			],
			rows: rows(function* ({ datasets, datasetIds }, database) {
				for (const [index, dataset] of datasets.entries())
					if (dataset.keyScheme)
						for (const {
							release,
							code,
							key,
						} of dataset.areaKeys?.() ?? [])
							yield [
								datasetIds[index]!,
								area(database, dataset.slug, release, code).id,
								dataset.keyScheme,
								key,
							];
			}),
		},
		area_relationship: {
			strict: true,
			columns: [
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				`relation TEXT NOT NULL CHECK (relation IN (${AREA_RELATIONSHIPS.map((name) => `'${name}'`).join(",")}))`,
				"period_id INTEGER NOT NULL REFERENCES period(id)",
				"child_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"parent_version_id INTEGER NOT NULL REFERENCES area_version(id)",
			],
			key: [
				"dataset_id",
				"relation",
				"period_id",
				"child_version_id",
				"parent_version_id",
			],
			// What contains an area, across datasets: the key leads with the
			// dataset.
			indexes: [
				{
					name: "area_relationship_parent",
					columns: ["parent_version_id"],
				},
			],
			rows: rows(function* ({ datasets, datasetIds }, database) {
				for (const [index, dataset] of datasets.entries())
					for (const {
						relation,
						period,
						child,
						parent,
					} of dataset.relationships?.() ?? [])
						yield [
							datasetIds[index]!,
							relation,
							periodId(database, dataset.slug, period),
							area(
								database,
								dataset.slug,
								child.release,
								child.code,
							).id,
							area(
								database,
								dataset.slug,
								parent.release,
								parent.code,
							).id,
						];
			}),
		},
		observation: {
			strict: true,
			columns: [
				"series_id INTEGER NOT NULL REFERENCES series(id)",
				"area_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				"period_id INTEGER NOT NULL REFERENCES period(id)",
				"value REAL",
				"status_id INTEGER NOT NULL DEFAULT 1 REFERENCES status(id)",
				"lower REAL",
				"upper REAL",
				"category_id INTEGER REFERENCES dimension_member(id)",
			],
			key: ["series_id", "area_version_id", "period_id"],
			constraints: [
				"CHECK (value IS NOT NULL OR category_id IS NOT NULL OR status_id <> 1)",
			],
			rows: rows(function (
				{ datasets, seriesIds, periods, category },
				database,
			) {
				// Most observations leave status, bounds and category at their defaults.
				// Bind those columns only for rows that need them.
				const ordinary = observationBatch(
					database,
					"series_id, area_version_id, period_id, value",
					4,
				);
				const detailed = observationBatch(
					database,
					"series_id, area_version_id, period_id, value, status_id, lower, upper, category_id",
					8,
				);
				for (const [index, dataset] of datasets.entries()) {
					const ids = seriesIds[index]!;
					const releases = ids.map((id) => seriesReleases.get(id)!);
					let previousCode: string | undefined;
					let previousRelease: number | undefined;
					let areaVersionId = 0;
					let previousPeriod: string | undefined;
					let periodId = 0;
					for (const observation of dataset.observations()) {
						const release = releases[observation.series];
						if (release === undefined)
							throw new Error(
								`Unknown series ${observation.series} in dataset ${dataset.slug}`,
							);
						if (
							observation.value !== null &&
							!Number.isFinite(observation.value)
						)
							throw new Error(
								`Non-finite value for ${observation.code} in dataset ${dataset.slug}`,
							);
						if (
							observation.code !== previousCode ||
							release !== previousRelease
						) {
							const found = areaAt(
								database,
								release,
								observation.code,
							);
							if (!found) {
								const at =
									dataset.series[observation.series]!.release;
								throw new Error(
									`Unknown area ${observation.code} in ${at.geography}/${at.id} for dataset ${dataset.slug}`,
								);
							}
							areaVersionId = found.id;
							previousCode = observation.code;
							previousRelease = release;
						}
						if (observation.period !== previousPeriod) {
							periodId = periods.id(
								observation.period,
								dataset.slug,
							);
							previousPeriod = observation.period;
						}
						const id = ids[observation.series]!;
						const { value, status, lower, upper } = observation;
						if (
							(status === undefined || status === "observed") &&
							lower == null &&
							upper == null &&
							observation.category === undefined
						) {
							ordinary.parameters.push(
								id,
								areaVersionId,
								periodId,
								value,
							);
							ordinary.flushFull();
						} else {
							const statusId = statusIds.get(
								status ?? "observed",
							);
							if (statusId === undefined)
								throw new Error(
									`Unknown status ${status} in dataset ${dataset.slug}`,
								);
							detailed.parameters.push(
								id,
								areaVersionId,
								periodId,
								value,
								statusId,
								lower ?? null,
								upper ?? null,
								category(dataset, observation.category),
							);
							detailed.flushFull();
						}
					}
				}
				ordinary.finish();
				detailed.finish();
				return [];
			}),
			views: {
				v_observation: `
SELECT d.slug AS dataset, m.slug AS measure, mu.label AS unit,
  (SELECT group_concat(dim.slug || '=' || dm.code, '; ')
   FROM series_member sm JOIN dimension dim ON dim.id = sm.dimension_id
   JOIN dimension_member dm ON dm.id = sm.member_id
   WHERE sm.series_id = s.id) AS members,
  a.code AS area_code, coalesce(n.name, v.name) AS area_name,
  r.geography, r.release AS release, p.label AS period,
  o.value, o.lower, o.upper, c.code AS category, st.slug AS status,
  s.method, src.licence
FROM observation o
JOIN series s ON s.id = o.series_id
JOIN dataset d ON d.id = s.dataset_id
JOIN source src ON src.id = d.source_id
JOIN measure m ON m.id = s.measure_id
JOIN unit mu ON mu.id = m.unit_id
JOIN area_version v ON v.id = o.area_version_id
JOIN area a ON a.id = v.area_id
JOIN area_release r ON r.id = s.release_id
JOIN period p ON p.id = o.period_id
JOIN status st ON st.id = o.status_id
LEFT JOIN dimension_member c ON c.id = o.category_id
LEFT JOIN dataset_area_name n ON n.dataset_id = d.id AND n.area_version_id = v.id`,
			},
		},
		election: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"dataset_id INTEGER NOT NULL REFERENCES dataset(id)",
				"label TEXT NOT NULL",
				"kind TEXT NOT NULL CHECK (kind IN ('general','local'))",
				"date TEXT NOT NULL",
				"release_id INTEGER NOT NULL REFERENCES area_release(id)",
			],
			key: ["id"],
			constraints: [
				"UNIQUE (dataset_id, label)",
				"UNIQUE (dataset_id, date)",
			],
			rows: rows(function* ({ datasets, datasetIds }, database) {
				for (const [index, dataset] of datasets.entries())
					for (const election of dataset.elections?.() ?? [])
						yield [
							ids.election.assign(dataset.slug, election.label),
							datasetIds[index]!,
							election.label,
							election.kind,
							election.date,
							releasePosition(database, election.release),
						];
			}),
		},
		party: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"code TEXT NOT NULL UNIQUE",
				"key TEXT NOT NULL UNIQUE",
				"name TEXT NOT NULL",
				"colour TEXT",
			],
			key: ["id"],
			rows: (database) =>
				parties(database).rows.map((party) => [
					party.id,
					party.code,
					party.key,
					party.name,
					party.colour,
				]),
		},
		contest: {
			strict: true,
			rowid: true,
			columns: [
				"id INTEGER NOT NULL",
				"election_id INTEGER NOT NULL REFERENCES election(id)",
				"area_version_id INTEGER NOT NULL REFERENCES area_version(id)",
				...CONTEST_TEXT_COLUMNS.map((column) => `${column} TEXT`),
				"region_text TEXT",
				"country_text TEXT",
				"region_area_version_id INTEGER REFERENCES area_version(id)",
				"country_area_version_id INTEGER REFERENCES area_version(id)",
				"first_party_id INTEGER REFERENCES party(id)",
				"second_party_id INTEGER REFERENCES party(id)",
				"winner_party_id INTEGER REFERENCES party(id)",
			],
			key: ["id"],
			constraints: [
				"UNIQUE (election_id, area_version_id)",
				// A name is stored as text only where it names no held area.
				"CHECK (region_text IS NULL OR region_area_version_id IS NULL)",
				"CHECK (country_text IS NULL OR country_area_version_id IS NULL)",
			],
			rows: rows(function* ({ datasets }, database) {
				const { idOfCode, idOfKey } = parties(database);
				for (const dataset of datasets)
					for (const {
						label,
						date,
						contests,
					} of dataset.elections?.() ?? []) {
						const election = ids.election.assign(
							dataset.slug,
							label,
						);
						const year = Number(date.slice(0, 4));
						for (const { release, code, contest } of contests) {
							/** The area a name is, else the name as text. */
							const named = (column: "region" | "country") => {
								const text = contest?.[column] ?? null;
								const geography =
									dataset.contestAreas?.[column];
								const found =
									text !== null && geography
										? namedArea(
												database,
												geography,
												year,
												text,
											)
										: undefined;
								return found === undefined
									? { id: null, text }
									: { id: found, text: null };
							};
							const region = named("region");
							const country = named("country");
							yield [
								contestId(dataset.slug, label, release, code),
								election,
								area(database, dataset.slug, release, code).id,
								...CONTEST_TEXT_COLUMNS.map(
									(column) => contest?.[column] ?? null,
								),
								region.text,
								country.text,
								region.id,
								country.id,
								contest?.first_party
									? idOfCode(contest.first_party)
									: null,
								contest?.second_party
									? idOfCode(contest.second_party)
									: null,
								contest?.winner
									? idOfKey(contest.winner)
									: null,
							];
						}
					}
			}),
			views: {
				v_contest: `
SELECT c.id AS contest_id, d.slug AS dataset, e.label AS election, e.kind, e.date AS polling_day,
  a.code AS area_code, c.area_name, r.geography, r.release AS release,
  c.authority_code, c.authority_name, coalesce(rv.name, c.region_text) AS region,
  coalesce(cv.name, c.country_text) AS country, c.constituency_type, c.result,
  fp.code AS first_party, sp.code AS second_party, wp.key AS winner,
  e.dataset_id, c.area_version_id
FROM contest c
JOIN election e ON e.id = c.election_id
JOIN dataset d ON d.id = e.dataset_id
JOIN area_version v ON v.id = c.area_version_id
JOIN area a ON a.id = v.area_id
JOIN area_release r ON r.id = v.release_id
LEFT JOIN area_version rv ON rv.id = c.region_area_version_id
LEFT JOIN area_version cv ON cv.id = c.country_area_version_id
LEFT JOIN party fp ON fp.id = c.first_party_id
LEFT JOIN party sp ON sp.id = c.second_party_id
LEFT JOIN party wp ON wp.id = c.winner_party_id`,
			},
		},
		candidacy: {
			strict: true,
			columns: [
				"contest_id INTEGER NOT NULL REFERENCES contest(id)",
				"position INTEGER NOT NULL",
				...CANDIDACY_COLUMNS.map((column) => `${column} TEXT`),
				"elected INTEGER NOT NULL CHECK (elected IN (0,1))",
			],
			key: ["contest_id", "position"],
			views: {
				// A candidate's party votes are the party's observation in the contest.
				v_candidacy: `
SELECT *, 100.0 * party_votes / valid_votes AS party_vote_share FROM (
  SELECT k.contest_id, k.position, k.given_name, k.family_name, k.gender, k.elected,
    c.dataset, c.election, c.polling_day, c.area_code, c.area_name,
    p.code AS party, p.name AS party_name,
    (SELECT o.value FROM observation o
     JOIN series s ON s.id = o.series_id
     JOIN measure m ON m.id = s.measure_id AND m.slug = 'party-votes'
     JOIN series_member sm ON sm.series_id = s.id
     JOIN dimension dim ON dim.id = sm.dimension_id AND dim.slug = 'party'
     JOIN dimension_member dm ON dm.id = sm.member_id AND dm.code = lower(p.key)
     WHERE s.method = 'published' AND s.dataset_id = c.dataset_id AND o.area_version_id = c.area_version_id
       AND o.period_id = (SELECT id FROM period WHERE label = c.polling_day)) AS party_votes,
    (SELECT o.value FROM observation o
     JOIN series s ON s.id = o.series_id
     JOIN measure m ON m.id = s.measure_id AND m.slug = 'valid-votes'
     WHERE s.method = 'published' AND s.dataset_id = c.dataset_id AND o.area_version_id = c.area_version_id
       AND o.period_id = (SELECT id FROM period WHERE label = c.polling_day)) AS valid_votes
  FROM candidacy k
  JOIN v_contest c ON c.contest_id = k.contest_id
  JOIN contest ct ON ct.id = k.contest_id
  LEFT JOIN party p ON p.id = coalesce(ct.first_party_id, ct.winner_party_id))`,
			},
			rows: rows(function* ({ datasets }, database) {
				for (const dataset of datasets)
					for (const { label, contests } of dataset.elections?.() ??
						[])
						for (const { release, code, elected } of contests) {
							if (elected)
								yield [
									contestId(
										dataset.slug,
										label,
										release,
										code,
									),
									1,
									...CANDIDACY_COLUMNS.map(
										(column) => elected[column] ?? null,
									),
									1,
								];
						}
				// The last statistics table: every row is written.
				for (const dataset of datasets) dataset.verify?.(database);
			}),
		},
	};
}
