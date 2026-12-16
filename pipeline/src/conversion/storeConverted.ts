import { mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	SERIES_GAP_REASONS,
	codeCheckSql,
	codeOf,
	decodeSql,
} from "@uk-data-atlas/atlas-db";
import type { IdRegistries } from "../ids/idRegistries.ts";
import type { ConvertedSeries } from "./convertSeries.ts";
import type { ConversionRule, MeasureRow } from "./rules.ts";
import { BACKTEST_SCHEMA, BACKTEST_TABLES } from "./storeBacktest.ts";

/**
 * The `converted-series` component, and its copy into `atlas.sqlite`.
 *
 * The component numbers its series itself (`n`). They take their `series.id`
 * from the id registry when `assemble-atlas` copies them in, as every other
 * series does.
 */

/** A gap's reason is stored as its code in `SERIES_GAP_REASONS`. */
const GAP_REASON_CHECK = codeCheckSql(SERIES_GAP_REASONS, "reason");

/** `not-carried` gaps are stored as shared sets of areas, not in the gap table. */
const NOT_CARRIED = codeOf(SERIES_GAP_REASONS, "not-carried");

/** The references are left out of the component, which holds no table to refer to. */
const measureConversion = (measure = "", basis = "") => `
CREATE TABLE measure_conversion (
	measure_id INTEGER PRIMARY KEY${measure},
	rule TEXT NOT NULL CHECK (rule IN ('sum','rebuild','carry','refuse')),
	-- The one weight basis a split of the measure may be estimated on.
	split_basis_id TEXT${basis},
	reason TEXT NOT NULL) STRICT;
`;

/**
 * Why a published series was not converted onto a standard release. One row
 * for each dataset, measure, source release, target release and reason, with
 * the number of series it covers. A measure refused outright has its reason
 * in `measure_conversion` and a row here for each target it was offered.
 */
const conversionSkip = (release = "", dataset = "", measure = "") => `
CREATE TABLE conversion_skip (
	dataset_id INTEGER NOT NULL${dataset},
	measure_id INTEGER NOT NULL${measure},
	source_release_id INTEGER NOT NULL${release},
	target_release_id INTEGER NOT NULL${release},
	reason TEXT NOT NULL CHECK (reason IN ('refused-measure','no-route','published-on-target','missing-component','no-values','better-route','residual')),
	series INTEGER NOT NULL CHECK (series > 0),
	PRIMARY KEY (dataset_id, measure_id, source_release_id, target_release_id, reason)) WITHOUT ROWID, STRICT;
`;

export const CONVERTED_COMPONENT_SCHEMA = `
CREATE TABLE converted_series (
	n INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, plan_id TEXT NOT NULL,
	dataset_id INTEGER NOT NULL, measure_id INTEGER NOT NULL, release_id INTEGER NOT NULL,
	rule TEXT NOT NULL, basis_id TEXT NOT NULL, exact INTEGER NOT NULL,
	exact_share REAL NOT NULL CHECK (exact_share BETWEEN 0 AND 1),
	coverage REAL NOT NULL CHECK (coverage BETWEEN 0 AND 1), note TEXT,
	check_compared INTEGER, check_max_difference REAL) STRICT;
CREATE TABLE converted_input (
	n INTEGER NOT NULL, position INTEGER NOT NULL, role TEXT NOT NULL,
	input_series_id INTEGER NOT NULL, input_key TEXT NOT NULL,
	PRIMARY KEY (n, position)) WITHOUT ROWID, STRICT;
CREATE TABLE converted_crosswalk (
	n INTEGER NOT NULL, position INTEGER NOT NULL,
	crosswalk_id INTEGER NOT NULL, slug TEXT NOT NULL, reversed INTEGER NOT NULL,
	PRIMARY KEY (n, position)) WITHOUT ROWID, STRICT;
CREATE TABLE converted_observation (
	n INTEGER NOT NULL, area_version_id INTEGER NOT NULL, period_id INTEGER NOT NULL,
	value REAL NOT NULL, status_id INTEGER NOT NULL, lower REAL, upper REAL,
	estimated_share REAL CHECK (estimated_share BETWEEN 0 AND 1),
	PRIMARY KEY (n, area_version_id, period_id)) WITHOUT ROWID, STRICT;
CREATE TABLE converted_gap (
	n INTEGER NOT NULL, area_version_id INTEGER NOT NULL, period_id INTEGER NOT NULL,
	reason INTEGER NOT NULL CHECK (${GAP_REASON_CHECK} AND reason <> ${NOT_CARRIED}),
	PRIMARY KEY (n, area_version_id, period_id)) WITHOUT ROWID, STRICT;
CREATE TABLE converted_not_carried (
	n INTEGER NOT NULL, period_id INTEGER NOT NULL, area_set_id INTEGER NOT NULL,
	PRIMARY KEY (n, period_id, area_set_id)) WITHOUT ROWID, STRICT;
CREATE TABLE converted_area_set (
	area_set_id INTEGER NOT NULL, area_version_id INTEGER NOT NULL,
	PRIMARY KEY (area_set_id, area_version_id)) WITHOUT ROWID, STRICT;
${measureConversion()}
${conversionSkip()}
${BACKTEST_SCHEMA}
`;

/**
 * What `atlas.sqlite` holds about a converted series beside its `series` row
 * and its observations.
 *
 * - `series_input`: the published series it was computed from. A total
 *   added up before it was converted names every series it adds, each as a
 *   `value`.
 * - `series_conversion`: its rule and weight basis. `exact` is 1 where every
 *   value is an exact regrouping and 0 where some are estimated splits.
 *   `exact_share` is the share of the series' value that reached its area by
 *   regrouping whole source areas, and `coverage` the share of the areas
 *   reached or dropped that hold a value. See `qualityOf` in `convertSeries.ts`.
 * - `series_crosswalk`: the crosswalks of its route, in order.
 * - `series_estimate`: each estimated value's share that took a split or a
 *   pruned pair, so `1 - estimated_share` of it was regrouped exactly. A
 *   regrouped value has no row. This is where per-value uncertainty belongs.
 * - `series_gap`: the areas of the series' own release it has no value for,
 *   and why, as the reason's code in `SERIES_GAP_REASONS`.
 * - `series_not_carried` and `not_carried_set`: the source areas whose value
 *   no crosswalk carried (the reason `not-carried`). Each step of a route
 *   drops the same areas for every series that takes it, so a series names
 *   the set each step dropped in each period, and series share the sets.
 *   `v_series_gap` shows both kinds of gap, one row per area, by reason name.
 * - `measure_conversion`: the rule of every measure, with the reason a
 *   refused one is refused.
 * - `conversion_skip`: the published series left out of a standard release,
 *   and why.
 */
export const ATLAS_CONVERSION_SCHEMA = `
CREATE TABLE series_input (
	series_id INTEGER NOT NULL REFERENCES series(id),
	input_series_id INTEGER NOT NULL REFERENCES series(id),
	role TEXT NOT NULL CHECK (role IN ('value','numerator','denominator','weight')),
	PRIMARY KEY (series_id, input_series_id)) WITHOUT ROWID, STRICT;
CREATE TABLE series_conversion (
	series_id INTEGER PRIMARY KEY REFERENCES series(id),
	rule TEXT NOT NULL CHECK (rule IN ('sum','rebuild','carry')),
	basis_id TEXT NOT NULL REFERENCES weight_basis(id),
	exact INTEGER NOT NULL CHECK (exact IN (0, 1)),
	exact_share REAL NOT NULL CHECK (exact_share BETWEEN 0 AND 1),
	coverage REAL NOT NULL CHECK (coverage BETWEEN 0 AND 1),
	note TEXT) STRICT;
CREATE TABLE series_crosswalk (
	series_id INTEGER NOT NULL REFERENCES series(id),
	position INTEGER NOT NULL,
	crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id),
	reversed INTEGER NOT NULL CHECK (reversed IN (0, 1)),
	PRIMARY KEY (series_id, position)) WITHOUT ROWID, STRICT;
CREATE TABLE series_estimate (
	series_id INTEGER NOT NULL REFERENCES series(id),
	area_version_id INTEGER NOT NULL REFERENCES area_version(id),
	period_id INTEGER NOT NULL REFERENCES period(id),
	estimated_share REAL NOT NULL CHECK (estimated_share BETWEEN 0 AND 1),
	PRIMARY KEY (series_id, area_version_id, period_id)) WITHOUT ROWID, STRICT;
CREATE TABLE series_gap (
	series_id INTEGER NOT NULL REFERENCES series(id),
	area_version_id INTEGER NOT NULL REFERENCES area_version(id),
	period_id INTEGER NOT NULL REFERENCES period(id),
	reason INTEGER NOT NULL CHECK (${GAP_REASON_CHECK} AND reason <> ${NOT_CARRIED}),
	PRIMARY KEY (series_id, area_version_id, period_id)) WITHOUT ROWID, STRICT;
CREATE TABLE not_carried_set (
	set_id INTEGER NOT NULL,
	area_version_id INTEGER NOT NULL REFERENCES area_version(id),
	PRIMARY KEY (set_id, area_version_id)) WITHOUT ROWID, STRICT;
CREATE TABLE series_not_carried (
	series_id INTEGER NOT NULL REFERENCES series(id),
	period_id INTEGER NOT NULL REFERENCES period(id),
	set_id INTEGER NOT NULL,
	PRIMARY KEY (series_id, period_id, set_id)) WITHOUT ROWID, STRICT;
CREATE VIEW v_series_gap AS SELECT series_id, area_version_id, period_id,
	${decodeSql(SERIES_GAP_REASONS, "reason")} AS reason FROM series_gap
UNION ALL SELECT n.series_id, s.area_version_id, n.period_id, 'not-carried'
	FROM series_not_carried n JOIN not_carried_set s ON s.set_id = n.set_id;
${measureConversion(" REFERENCES measure(id)", " REFERENCES weight_basis(id)")}
${conversionSkip(" REFERENCES area_release(id)", " REFERENCES dataset(id)", " REFERENCES measure(id)")}
${BACKTEST_SCHEMA}
`;

export type RuledMeasure = { measure: MeasureRow; rule: ConversionRule };

export const writeMeasureConversions = (
	database: DatabaseSync,
	rules: readonly RuledMeasure[],
) => {
	const insert = database.prepare(
		"INSERT INTO measure_conversion VALUES (?,?,?,?)",
	);
	for (const { measure, rule } of rules)
		insert.run(
			measure.id,
			rule.rule,
			rule.rule === "sum" ? rule.splitBasis : null,
			rule.reason,
		);
};

export type SkipRow = {
	datasetId: number;
	measureId: number;
	sourceReleaseId: number;
	targetReleaseId: number;
	reason: string;
	series: number;
};

export const writeSkips = (
	database: DatabaseSync,
	skips: readonly SkipRow[],
) => {
	const insert = database.prepare(
		"INSERT INTO conversion_skip VALUES (?,?,?,?,?,?)",
	);
	for (const skip of skips)
		insert.run(
			skip.datasetId,
			skip.measureId,
			skip.sourceReleaseId,
			skip.targetReleaseId,
			skip.reason,
			skip.series,
		);
};

/** Writes series one at a time, so no more than one is held in memory. */
/**
 * The share of an estimated value that took a split or a pruned pair, or
 * null for a regrouped one. A zero that was split is wholly estimated.
 */
export const estimatedShareOf = (
	o: Pick<ConvertedSeries["observations"][number], "value" | "estimated">,
): number | null => {
	if (o.estimated === undefined) return null;
	const size = Math.abs(o.value);
	if (size === 0) return o.estimated > 0 ? 1 : 0;
	return Math.min(1, Math.max(0, o.estimated / size));
};

export const openConvertedWriter = (path: string) => {
	mkdirSync(dirname(path), { recursive: true });
	const temporary = `${path}.tmp`;
	rmSync(temporary, { force: true });
	const database = new DatabaseSync(temporary);
	database.exec(`${CONVERTED_COMPONENT_SCHEMA}; BEGIN`);
	const series = database.prepare(
		"INSERT INTO converted_series VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
	);
	const input = database.prepare(
		"INSERT INTO converted_input VALUES (?,?,?,?,?)",
	);
	const crosswalk = database.prepare(
		"INSERT INTO converted_crosswalk VALUES (?,?,?,?,?)",
	);
	const observation = database.prepare(
		"INSERT INTO converted_observation VALUES (?,?,?,?,?,?,?,?)",
	);
	const columnsPerObservation = 8;
	const observationBatchRows = 64;
	const observationBatch = database.prepare(
		`INSERT INTO converted_observation VALUES ${Array<string>(
			observationBatchRows,
		)
			.fill("(?,?,?,?,?,?,?,?)")
			.join(",")}`,
	);
	const observationParameters = new Array<number | null>(
		observationBatchRows * columnsPerObservation,
	);
	const gap = database.prepare("INSERT INTO converted_gap VALUES (?,?,?,?)");
	const notCarried = database.prepare(
		"INSERT INTO converted_not_carried VALUES (?,?,?)",
	);
	const setArea = database.prepare(
		"INSERT INTO converted_area_set VALUES (?,?)",
	);
	// A set's id is fixed by its areas, so every series dropping the same
	// areas names one set.
	const sets = new Map<string, number>();
	const setOf = (areas: number[]) => {
		areas.sort((a, b) => a - b);
		const key = areas.join(",");
		let id = sets.get(key);
		if (id === undefined) {
			id = sets.size + 1;
			sets.set(key, id);
			for (const area of areas) setArea.run(id, area);
		}
		return id;
	};
	let n = 0;
	return {
		database,
		add(converted: ConvertedSeries) {
			n += 1;
			series.run(
				n,
				converted.key,
				converted.planId,
				converted.datasetId,
				converted.measureId,
				converted.releaseId,
				converted.rule,
				converted.basis,
				converted.observations.every((o) => o.lower === null) ? 1 : 0,
				converted.quality.exactShare,
				converted.quality.coverage,
				converted.note,
				converted.sourceCheck?.compared ?? null,
				converted.sourceCheck?.maxDifference ?? null,
			);
			for (const [position, entry] of converted.inputs.entries())
				input.run(
					n,
					position,
					entry.role,
					entry.series.id,
					entry.series.key,
				);
			for (const c of converted.crosswalks)
				crosswalk.run(n, c.position, c.id, c.slug, c.reversed ? 1 : 0);
			let index = 0;
			const rows = converted.observations;
			for (
				;
				index + observationBatchRows <= rows.length;
				index += observationBatchRows
			) {
				let parameter = 0;
				for (
					let row = index;
					row < index + observationBatchRows;
					row++
				) {
					const o = rows[row]!;
					observationParameters[parameter++] = n;
					observationParameters[parameter++] = o.area;
					observationParameters[parameter++] = o.period;
					observationParameters[parameter++] = o.value;
					observationParameters[parameter++] = o.status;
					observationParameters[parameter++] = o.lower;
					observationParameters[parameter++] = o.upper;
					observationParameters[parameter++] = estimatedShareOf(o);
				}
				observationBatch.run(...observationParameters);
			}
			for (; index < rows.length; index++) {
				const o = rows[index]!;
				observation.run(
					n,
					o.area,
					o.period,
					o.value,
					o.status,
					o.lower,
					o.upper,
					estimatedShareOf(o),
				);
			}
			const dropped = new Map<
				string,
				{ period: number; areas: number[] }
			>();
			for (const g of converted.gaps) {
				if (g.reason !== "not-carried") {
					gap.run(
						n,
						g.area,
						g.period,
						codeOf(SERIES_GAP_REASONS, g.reason),
					);
					continue;
				}
				if (g.step === undefined)
					throw new Error(
						`A not-carried gap of ${converted.key} does not say which step dropped it`,
					);
				const key = `${g.period}:${g.step}`;
				const entry = dropped.get(key) ?? {
					period: g.period,
					areas: [],
				};
				entry.areas.push(g.area);
				dropped.set(key, entry);
			}
			for (const { period, areas } of dropped.values())
				notCarried.run(n, period, setOf(areas));
		},
		finish() {
			database.exec("COMMIT");
			database.close();
			renameSync(temporary, path);
		},
		abandon() {
			database.close();
			rmSync(temporary, { force: true });
		},
	};
};

type ComponentSeries = {
	n: number;
	key: string;
	dataset_id: number;
	measure_id: number;
	release_id: number;
	rule: string;
	basis_id: string;
	exact: number;
	exact_share: number;
	coverage: number;
	note: string | null;
};

/**
 * Copies the component attached as `converted_component` into the database.
 * Returns how many series and observations it added.
 *
 * An input must still be the published series the component was computed
 * from, and a crosswalk the one it was routed through, or the copy fails: the
 * component was built for another base.
 */
export const copyConvertedSeries = (
	database: DatabaseSync,
	ids: IdRegistries,
) => {
	database.exec(ATLAS_CONVERSION_SCHEMA);
	const stale = (what: string) =>
		new Error(
			`The converted series were computed from another ${what}: rebuild converted-series`,
		);
	const mismatched = database
		.prepare(
			`SELECT count(*) AS n FROM converted_component.converted_crosswalk c
			LEFT JOIN crosswalk x ON x.id = c.crosswalk_id AND x.slug = c.slug
			WHERE x.id IS NULL`,
		)
		.get() as { n: number };
	if (mismatched.n > 0) throw stale("set of crosswalks");
	const inputs = database.prepare(
		`SELECT i.role, i.input_series_id AS id, s.id AS found
		FROM converted_component.converted_input i
		LEFT JOIN series s ON s.id = i.input_series_id AND s.key = i.input_key AND s.method = 'published'
		WHERE i.n = ? ORDER BY i.position`,
	);
	const insertSeries = database.prepare(
		"INSERT INTO series (id, dataset_id, measure_id, release_id, method, derived_from_id, key) VALUES (?,?,?,?,'converted',?,?)",
	);
	// The members every input of the first role shares: all of a single
	// input's, and those left once a total drops the dimension it adds over.
	const insertMembers = database.prepare(
		`INSERT INTO series_member (series_id, dimension_id, member_id)
		SELECT ?1, m.dimension_id, m.member_id FROM series_member m
		JOIN series_input i ON i.input_series_id = m.series_id AND i.series_id = ?1 AND i.role = ?2
		GROUP BY m.dimension_id, m.member_id
		HAVING count(*) = (SELECT count(*) FROM series_input WHERE series_id = ?1 AND role = ?2)`,
	);
	const insertInput = database.prepare(
		"INSERT INTO series_input VALUES (?,?,?)",
	);
	const insertConversion = database.prepare(
		"INSERT INTO series_conversion VALUES (?,?,?,?,?,?,?)",
	);
	const insertCrosswalks = database.prepare(
		"INSERT INTO series_crosswalk SELECT ?, position, crosswalk_id, reversed FROM converted_component.converted_crosswalk WHERE n = ?",
	);
	const insertObservations = database.prepare(
		`INSERT INTO observation (series_id, area_version_id, period_id, value, status_id, lower, upper)
		SELECT ?, area_version_id, period_id, value, status_id, lower, upper
		FROM converted_component.converted_observation WHERE n = ?`,
	);
	const insertEstimates = database.prepare(
		`INSERT INTO series_estimate SELECT ?, area_version_id, period_id, estimated_share
		FROM converted_component.converted_observation WHERE n = ? AND estimated_share IS NOT NULL`,
	);
	const insertGaps = database.prepare(
		"INSERT INTO series_gap SELECT ?, area_version_id, period_id, reason FROM converted_component.converted_gap WHERE n = ?",
	);
	const insertNotCarried = database.prepare(
		"INSERT INTO series_not_carried SELECT ?, period_id, area_set_id FROM converted_component.converted_not_carried WHERE n = ?",
	);
	const copies: { id: number; component: number }[] = [];
	let observations = 0;
	for (const row of database
		.prepare(
			"SELECT * FROM converted_component.converted_series ORDER BY n",
		)
		.all() as ComponentSeries[]) {
		const from = inputs.all(row.n) as {
			role: string;
			id: number;
			found: number | null;
		}[];
		if (from.length === 0 || from.some((input) => input.found === null))
			throw stale("set of published series");
		const id = ids.series.assign(row.key);
		insertSeries.run(
			id,
			row.dataset_id,
			row.measure_id,
			row.release_id,
			from[0]!.id,
			row.key,
		);
		for (const input of from) insertInput.run(id, input.id, input.role);
		insertMembers.run(id, from[0]!.role);
		insertConversion.run(
			id,
			row.rule,
			row.basis_id,
			row.exact,
			row.exact_share,
			row.coverage,
			row.note,
		);
		insertCrosswalks.run(id, row.n);
		copies.push({ id, component: row.n });
	}
	// The stable ids are assigned in component order. Visit the large output
	// tables in primary key order to reuse nearby SQLite pages during the copy.
	for (const { id, component } of copies.sort((a, b) => a.id - b.id)) {
		observations += Number(insertObservations.run(id, component).changes);
		insertEstimates.run(id, component);
		insertGaps.run(id, component);
		insertNotCarried.run(id, component);
	}
	database.exec(
		"INSERT INTO not_carried_set SELECT area_set_id, area_version_id FROM converted_component.converted_area_set",
	);
	for (const table of [
		"measure_conversion",
		"conversion_skip",
		...BACKTEST_TABLES,
	])
		database.exec(
			`INSERT INTO main.${table} SELECT * FROM converted_component.${table}`,
		);
	assertNothingPassesAsPublished(database);
	assertOneConvertedValuePerTarget(database);
	return { series: copies.length, observations };
};

/**
 * Only a published series may hold an observed value. Everything derived from
 * one says so on each value, so a reader that ignores the series' method still
 * cannot take a converted figure for a published one.
 */
export const assertNothingPassesAsPublished = (database: DatabaseSync) => {
	const passing = database
		.prepare(
			`SELECT count(*) AS n FROM observation
			WHERE status_id = 1
				AND series_id IN (SELECT id FROM series WHERE method <> 'published')`,
		)
		.get() as { n: number };
	if (passing.n > 0)
		throw new Error(
			`${passing.n} values of series that are not published have the status of an observed value`,
		);
};

/**
 * A converted value is the only one for its dataset, measure, members, target
 * release, area and period. Converted series of one dataset on several source
 * releases can reach the same area and period by different routes, and a
 * reader that sums or joins them would count it twice. The conversion keeps
 * the best route (see `betterRoute.ts`), and this fails the build if two
 * remain.
 */
export const assertOneConvertedValuePerTarget = (database: DatabaseSync) => {
	// Find the series that share a target before visiting their observations.
	const repeated = database
		.prepare(
			`WITH member_key AS (
				SELECT series_id, group_concat(dimension_id || '=' || member_id, ',') AS members
				FROM (
					SELECT series_id, dimension_id, member_id FROM series_member
					WHERE series_id IN (SELECT id FROM series WHERE method = 'converted')
					ORDER BY series_id, dimension_id)
				GROUP BY series_id),
			grouped AS (
				SELECT s.id, s.key, s.dataset_id AS dataset_id, s.measure_id AS measure_id,
					s.release_id || '|' || coalesce(k.members, '') AS target
				FROM series s LEFT JOIN member_key k ON k.series_id = s.id
				WHERE s.method = 'converted'),
			shared AS (
				SELECT dataset_id, measure_id, target FROM grouped
				GROUP BY dataset_id, measure_id, target HAVING count(*) > 1)
			SELECT min(g.key) || ' and ' || max(g.key) AS series, o.area_version_id AS area,
				o.period_id AS period
			FROM shared h
			CROSS JOIN grouped g ON g.dataset_id = h.dataset_id AND g.measure_id = h.measure_id AND g.target = h.target
			CROSS JOIN observation o ON o.series_id = g.id
			GROUP BY h.dataset_id, h.measure_id, h.target, o.area_version_id, o.period_id
			HAVING count(*) > 1
			ORDER BY min(g.key), o.area_version_id, o.period_id
			LIMIT 5`,
		)
		.all() as {
		series: string;
		area: number;
		period: number;
	}[];
	if (repeated.length > 0)
		throw new Error(
			`Converted series hold more than one value for the same target area and period, such as ${repeated
				.map(
					(row) =>
						`${row.series} (area_version ${row.area}, period ${row.period})`,
				)
				.join("; ")}`,
		);
};
