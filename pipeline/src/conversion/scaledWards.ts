import type { DatabaseSync } from "node:sqlite";
import type { IdRegistries } from "../ids/idRegistries.ts";
import { ATLAS_MODEL_SCHEMA } from "../notional/copyNotional.ts";
import { datasetInput } from "../storage/modelInputRefs.ts";
import {
	buildStep,
	readCrosswalks,
	reverseStep,
	type ConversionBasis,
	type CrosswalkRow,
	type Step,
} from "./crosswalkSteps.ts";
import { assertNothingPassesAsPublished } from "./storeConverted.ts";

/**
 * Ward populations for the years around the published ward estimates.
 *
 * ONS publishes ward estimates for one year, 2022, and small-area (LSOA)
 * estimates for every year. An LSOA is placed whole in the ward that fits it
 * best, so a ward's LSOA sum can miss its published count by a wide margin,
 * and a ward's series would jump into and out of 2022. This multiplies each
 * ward's LSOA sums by published 2022 / LSOA 2022, so every year has the level
 * of the published count and the year to year change of the LSOAs:
 *
 *   population-lsoa/population/lsoa:2021-12-ew-bgc-v5/sex=all~ward-scaled:ward:2026-05-uk-bgc
 *
 * One `modelled` series for each ward release the LSOAs were converted onto,
 * and one for the population of the Indices of Deprivation on the same LSOAs,
 * which is the only one held for 2025 and would otherwise jump there instead.
 * It has no value for 2022, which is published, and none for a ward with no
 * whole 2022 count: those keep the converted LSOA sum. The converted series
 * stay as they are, ranked after these.
 *
 * The bounds are not a confidence interval. They are the 99th percentile
 * error against the mid-2021 ward estimates ONS published (4.8%), widened for
 * each further year from 2022. See docs/conversion-accuracy.md.
 */

export const SCALED_WARD_MODEL = "ward-scaled";

/** The dataset of the published ward estimates, and the year they hold. */
const WARD_DATASET = "population";
const ANCHOR_YEAR = "2022";
const SMALL_AREA_DATASET = "population-lsoa";
/** Its 2025 edition holds the mid-2022 LSOA counts under 2025. */
const DEPRIVATION_DATASET = "imd";

const BOUND_FACTOR = 0.05;
const BOUND_GROWTH = 0.005;

const ABOUT = `Ward populations from small-area (LSOA) estimates, multiplied by the ward's published ${ANCHOR_YEAR} count over its small-area sum for ${ANCHOR_YEAR}, so each year has the level of the published count and the trend of the small areas. The population the Indices of Deprivation hold under 2025 was counted at mid-2022 and is scaled the same way. Bounds are ${BOUND_FACTOR * 100}% of the value a year away from ${ANCHOR_YEAR} and ${BOUND_GROWTH * 100} points more for each further year, see docs/conversion-accuracy.md.`;

/** The share of a value its bounds lie either side of it. */
export const scaledBound = (year: number): number =>
	BOUND_FACTOR +
	BOUND_GROWTH * Math.max(0, Math.abs(year - Number(ANCHOR_YEAR)) - 1);

type SourceSeries = {
	id: number;
	key: string;
	dataset_id: number;
	measure_id: number;
};

/** By area version, then period id. */
type Values = Map<number, Map<number, number>>;

export const writeScaledWards = (
	database: DatabaseSync,
	ids: Pick<IdRegistries, "series">,
): { series: number; values: number } => {
	const summary = { series: 0, values: 0 };
	const targets = database
		.prepare(
			`SELECT s.id, s.key, s.dataset_id, s.measure_id, s.release_id, r.release, s.derived_from_id,
				d.slug AS dataset, source.release_id AS source_release_id, source.key AS source_key
			FROM series s
			JOIN series source ON source.id = s.derived_from_id AND source.method = 'published'
			JOIN dataset d ON d.id = s.dataset_id AND d.slug IN (?1, ?2)
			JOIN measure m ON m.id = s.measure_id AND m.slug = 'population'
			JOIN area_release r ON r.id = s.release_id AND r.geography = 'ward'
			WHERE s.method = 'converted' ORDER BY d.slug <> ?1, r.release, s.key`,
		)
		.all(SMALL_AREA_DATASET, DEPRIVATION_DATASET) as Array<
		SourceSeries & {
			release_id: number;
			release: string;
			derived_from_id: number;
			dataset: string;
			source_release_id: number;
			source_key: string;
		}
	>;
	const anchor = database
		.prepare("SELECT id FROM period WHERE label = ?")
		.get(ANCHOR_YEAR) as { id: number } | undefined;
	if (targets.length === 0 || !anchor) return summary;

	const yearOf = new Map(
		(
			database
				.prepare("SELECT id, label FROM period WHERE kind = 'year'")
				.all() as { id: number; label: string }[]
		).map(({ id, label }) => [id, Number(label)]),
	);
	const readObservations = database.prepare(
		"SELECT area_version_id AS area, period_id AS period, value FROM observation WHERE series_id = ? AND value IS NOT NULL",
	);
	const observations = (series: number) =>
		readObservations.all(series) as {
			area: number;
			period: number;
			value: number;
		}[];
	const smallAreas = cached((series: number) => {
		const values: Values = new Map();
		for (const { area, period, value } of observations(series))
			(values.get(area) ?? values.set(area, new Map()).get(area)!).set(
				period,
				value,
			);
		return values;
	});
	const routeOf = routeReader(database);
	const published = publishedWards(database, anchor.id);

	const insertSeries = database.prepare(
		"INSERT INTO series (id, dataset_id, measure_id, release_id, method, derived_from_id, key) VALUES (?, ?, ?, ?, 'modelled', ?, ?)",
	);
	const insertMembers = database.prepare(
		"INSERT INTO series_member (series_id, dimension_id, member_id) SELECT ?, dimension_id, member_id FROM series_member WHERE series_id = ?",
	);
	const insertRoute = database.prepare(
		"INSERT INTO series_crosswalk SELECT ?, position, crosswalk_id, reversed FROM series_crosswalk WHERE series_id = ?",
	);
	const insertObservation = database.prepare(
		"INSERT INTO observation (series_id, area_version_id, period_id, value, status_id, lower, upper) VALUES (?, ?, ?, ?, 2, ?, ?)",
	);
	// The LSOA estimates of each LSOA release, whose 2022 sums set the level.
	const levels = new Map(
		targets
			.filter(({ dataset }) => dataset === SMALL_AREA_DATASET)
			.map((row) => [row.source_release_id, row.derived_from_id]),
	);
	const written: { id: number; source: string }[] = [];
	for (const target of targets) {
		const wards = published(target.release_id);
		const levelSeries = levels.get(target.source_release_id);
		if (wards.size === 0 || levelSeries === undefined) continue;
		const source = smallAreas(target.derived_from_id);
		const levelSource = smallAreas(levelSeries);
		const members = wardMembers(source.keys(), routeOf(target.id));
		const sumOf = (from: Values, ward: number, period: number) => {
			let sum = 0;
			for (const [area, weight] of members.get(ward) ?? []) {
				const value = from.get(area)?.get(period);
				if (value === undefined) return undefined;
				sum += value * weight;
			}
			return sum;
		};
		const rows: [number, number, number, number, number][] = [];
		for (const { area, period, value } of observations(target.id)) {
			// The conversion carried the small areas along this route, so the
			// sums must be the ones it stored. If not, the 2022 sum it
			// left out in favour of the published count is not known either.
			const sum = sumOf(source, area, period);
			if (sum === undefined || Math.abs(sum - value) > 1e-6)
				throw new Error(
					`${target.key}: area version ${area} holds ${value} but its small areas add up to ${sum}`,
				);
			if (period === anchor.id) continue;
			const count = wards.get(area);
			const level = sumOf(levelSource, area, anchor.id);
			const year = yearOf.get(period);
			if (!count || !level || year === undefined) continue;
			const scaled = (value * count) / level;
			const bound = scaledBound(year);
			rows.push([
				area,
				period,
				Math.round(scaled),
				Math.floor(scaled * (1 - bound)),
				Math.ceil(scaled * (1 + bound)),
			]);
		}
		if (rows.length === 0) continue;
		const key = `${target.source_key}~${SCALED_WARD_MODEL}:ward:${target.release}`;
		const id = ids.series.assign(key);
		insertSeries.run(
			id,
			target.dataset_id,
			target.measure_id,
			target.release_id,
			target.derived_from_id,
			key,
		);
		insertMembers.run(id, target.id);
		insertRoute.run(id, target.id);
		for (const row of rows) insertObservation.run(id, ...row);
		written.push({ id, source: target.source_key });
		summary.series++;
		summary.values += rows.length;
	}
	if (written.length > 0) writeModel(database, written);
	assertNothingPassesAsPublished(database);
	return summary;
};

/**
 * The steps of a converted series' route, as the conversion walked them. A
 * step can use several crosswalks between the same two releases, each source
 * area taking the first that has an edge for it, so those are one step here.
 */
const routeReader = (database: DatabaseSync) => {
	const crosswalks = new Map(
		readCrosswalks(database).map((row) => [row.id, row]),
	);
	const route = database.prepare(
		"SELECT crosswalk_id, reversed FROM series_crosswalk WHERE series_id = ? ORDER BY position",
	);
	const basisOf = database.prepare(
		"SELECT basis_id FROM series_conversion WHERE series_id = ?",
	);
	const steps = new Map<string, Step>();
	const stepOf = (
		hop: { crosswalks: CrosswalkRow[]; reversed: boolean },
		basis: ConversionBasis,
	) => {
		const key = `${basis}:${hop.reversed}:${hop.crosswalks.map(({ id }) => id).join("+")}`;
		let step = steps.get(key);
		if (!step) {
			step = buildStep(database, hop.crosswalks, basis);
			if (hop.reversed) step = reverseStep(step);
			steps.set(key, step);
		}
		return step;
	};
	return (series: number): Step[] => {
		const hops: { crosswalks: CrosswalkRow[]; reversed: boolean }[] = [];
		for (const row of route.all(series) as {
			crosswalk_id: number;
			reversed: number;
		}[]) {
			const crosswalk = crosswalks.get(row.crosswalk_id)!;
			const last = hops.at(-1);
			const beside = last?.crosswalks[0];
			if (
				last &&
				beside?.fromRelease === crosswalk.fromRelease &&
				beside.toRelease === crosswalk.toRelease
			)
				last.crosswalks.push(crosswalk);
			else
				hops.push({
					crosswalks: [crosswalk],
					reversed: row.reversed === 1,
				});
		}
		const { basis_id } = basisOf.get(series) as {
			basis_id: ConversionBasis;
		};
		return hops.map((hop) => stepOf(hop, basis_id));
	};
};

/** The share of each small area in each ward at the end of a route. */
const wardMembers = (
	areas: Iterable<number>,
	steps: readonly Step[],
): Map<number, Map<number, number>> => {
	let members = new Map<number, Map<number, number>>();
	for (const area of areas) members.set(area, new Map([[area, 1]]));
	for (const step of steps) {
		const next = new Map<number, Map<number, number>>();
		for (const [from, parts] of members)
			for (const { to, weight } of step.edges.get(from) ?? []) {
				const into = next.get(to) ?? next.set(to, new Map()).get(to)!;
				for (const [area, share] of parts)
					into.set(area, (into.get(area) ?? 0) + share * weight);
			}
		members = next;
	}
	return members;
};

/**
 * The published count of each ward on a release in the anchor year: the total
 * the conversion made of whole published wards, or on the release ONS
 * publishes on, the sum of the single years of age. A ward that needed a
 * split is left out, since its count is an estimate itself.
 */
const publishedWards = (database: DatabaseSync, period: number) => {
	// The number of members a series fixes besides sex=all: none for the
	// total of all ages, one for a single year of age.
	const series = database.prepare(
		`SELECT s.id, s.method, count(am.id) AS ages
		FROM series s
		JOIN dataset d ON d.id = s.dataset_id AND d.slug = ?
		JOIN measure m ON m.id = s.measure_id AND m.slug = 'population'
		JOIN series_member x ON x.series_id = s.id
		JOIN dimension xd ON xd.id = x.dimension_id AND xd.slug = 'sex'
		JOIN dimension_member xm ON xm.id = x.member_id AND xm.code = 'all'
		LEFT JOIN series_member a ON a.series_id = s.id AND a.dimension_id <> x.dimension_id
		LEFT JOIN dimension_member am ON am.id = a.member_id
		WHERE s.release_id = ? AND s.method IN ('published', 'converted')
		GROUP BY s.id`,
	);
	const counts = database.prepare(
		"SELECT area_version_id AS area, value FROM observation WHERE series_id = ? AND period_id = ? AND value IS NOT NULL AND status_id IN (1, 6)",
	);
	return (release: number): Map<number, number> => {
		const held = series.all(WARD_DATASET, release) as {
			id: number;
			method: string;
			ages: number;
		}[];
		const totals = held.filter(({ ages }) => ages === 0);
		const parts =
			totals.length > 0
				? totals
				: held.filter(({ method }) => method === "published");
		if (totals.length > 1)
			throw new Error(
				`Release ${release} has ${totals.length} ward population totals`,
			);
		const sums = new Map<number, { value: number; parts: number }>();
		for (const { id } of parts)
			for (const { area, value } of counts.all(id, period) as {
				area: number;
				value: number;
			}[]) {
				const sum = sums.get(area) ?? { value: 0, parts: 0 };
				sums.set(area, {
					value: sum.value + value,
					parts: sum.parts + 1,
				});
			}
		return new Map(
			[...sums]
				.filter(([, sum]) => sum.parts === parts.length)
				.map(([area, sum]) => [area, sum.value]),
		);
	};
};

const writeModel = (
	database: DatabaseSync,
	written: { id: number; source: string }[],
) => {
	database.exec(
		ATLAS_MODEL_SCHEMA.replaceAll(
			"CREATE TABLE ",
			"CREATE TABLE IF NOT EXISTS ",
		),
	);
	database
		.prepare("INSERT INTO model VALUES (?, ?, NULL, ?, ?)")
		.run(
			SCALED_WARD_MODEL,
			"Ward populations scaled to the published ward estimates",
			BOUND_FACTOR,
			ABOUT,
		);
	const insertInput = database.prepare(
		"INSERT INTO model_input VALUES (?, ?, ?)",
	);
	for (const source of new Set(written.map((row) => row.source)))
		insertInput.run(SCALED_WARD_MODEL, "small-area population", source);
	insertInput.run(
		SCALED_WARD_MODEL,
		"ward population",
		datasetInput(WARD_DATASET, `mid-${ANCHOR_YEAR} ward estimates`),
	);
	const insertSeriesModel = database.prepare(
		"INSERT INTO series_model VALUES (?, ?)",
	);
	for (const { id } of written) insertSeriesModel.run(id, SCALED_WARD_MODEL);
};

const cached = <T>(read: (key: number) => T) => {
	const held = new Map<number, T>();
	return (key: number): T => {
		if (!held.has(key)) held.set(key, read(key));
		return held.get(key)!;
	};
};
