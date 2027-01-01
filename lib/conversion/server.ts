import { join } from "node:path";
import {
	DATASET_DECLARATIONS,
	type DatasetDeclaration,
	type DeclaredField,
	type DisplayMapView,
	calculateTotal,
} from "@uk-data-atlas/datasets";
import { holdsYearMaps } from "@uk-data-atlas/catalogue";
import {
	openReadOnlyDatabase,
	type ReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";
import { valueOf } from "@/lib/datasets/displayValue";
import {
	SCALE_TARGETS,
	manifestKey,
	type ConversionManifest,
	type ConversionManifests,
	type ConvertedValues,
	type ScaleNotch,
	type ScaleTarget,
} from "./types";

/**
 * A declared dataset's map measure on another boundary set, read from the
 * converted series the build holds. Each converted series is placed back into
 * a record by the declaration's own `fields`, the declaration's `computed`
 * rules fill what the publisher did not publish, and the display measure's
 * formula is applied to the record, so a share is rebuilt from converted
 * counts rather than averaged. Server only.
 */

const databasePath = () =>
	join(/* turbopackIgnore: true */ process.cwd(), "data/build/atlas.sqlite");

type Json = number | string | boolean | null | Json[] | { [key: string]: Json };
type JsonRecord = { [key: string]: Json };

type ConvertedSeries = {
	id: number;
	measure: string;
	members: Map<string, { code: string; label: string }>;
	rule: string;
	basis: string;
	exact: boolean;
	exactShare: number;
	coverage: number;
	/** Set for a model's estimates, which hold no per-area exact share. */
	modelled?: boolean;
	/** How the measure combines across areas, and the measure a mean is weighted by. */
	aggregation?: string;
	weight?: string;
};

const SERIES_SQL = `SELECT s.id, m.slug AS measure, m.aggregation, w.slug AS weight,
		c.rule, c.basis_id AS basis, c.exact, c.exact_share, c.coverage
	FROM series s
	JOIN dataset d ON d.id = s.dataset_id
	JOIN measure m ON m.id = s.measure_id
	LEFT JOIN measure w ON w.id = m.weight_id
	JOIN area_release r ON r.id = s.release_id
	JOIN series_conversion c ON c.series_id = s.id
	WHERE d.slug = ? AND r.geography = ? AND r.release = ? AND s.method = 'converted'
	ORDER BY s.id`;

/**
 * Openly licensed model estimates on the target, such as notional 2019
 * general election votes on the 2024 seats. A model splits votes by where
 * residents live and by local results, which reaches areas a regrouping
 * cannot. Share-alike models, should one be added, are left out.
 */
const MODELLED_SQL = `SELECT s.id, m.slug AS measure, md.id AS model, md.label AS label
	FROM series s
	JOIN dataset d ON d.id = s.dataset_id
	JOIN measure m ON m.id = s.measure_id
	JOIN area_release r ON r.id = s.release_id
	JOIN series_model sm ON sm.series_id = s.id
	JOIN model md ON md.id = sm.model_id
	WHERE d.slug = ? AND r.geography = ? AND r.release = ? AND s.method = 'modelled'
		AND md.licence_id IS NULL
	ORDER BY s.id`;

const MEMBER_SQL = `SELECT d.slug AS dimension, dm.code, dm.label
	FROM series_member sm
	JOIN dimension d ON d.id = sm.dimension_id
	JOIN dimension_member dm ON dm.id = sm.member_id
	WHERE sm.series_id = ?`;

const PERIOD_SQL = `SELECT DISTINCT p.label FROM observation o JOIN period p ON p.id = o.period_id WHERE o.series_id = ?`;

const OBSERVATION_SQL = `SELECT a.code, o.value
	FROM observation o
	JOIN period p ON p.id = o.period_id
	JOIN area_version v ON v.id = o.area_version_id
	JOIN area a ON a.id = v.area_id
	WHERE o.series_id = ? AND p.label = ? AND o.value IS NOT NULL`;

const PERIODS_OBSERVATION_SQL = `SELECT a.code, p.label, o.value
	FROM observation o
	JOIN period p ON p.id = o.period_id
	JOIN area_version v ON v.id = o.area_version_id
	JOIN area a ON a.id = v.area_id
	WHERE o.series_id = ? AND p.label <= ? AND o.value IS NOT NULL`;

const AREA_COUNT_SQL = `SELECT count(*) AS areas
	FROM area_version v
	JOIN area_release r ON r.id = v.release_id
	WHERE r.geography = ? AND r.release = ?`;

const ESTIMATE_SQL = `SELECT a.code, e.estimated_share AS share
	FROM series_estimate e
	JOIN period p ON p.id = e.period_id
	JOIN area_version v ON v.id = e.area_version_id
	JOIN area a ON a.id = v.area_id
	WHERE e.series_id = ? AND p.label = ? AND e.estimated_share > 0`;

const memberCode = (key: string) =>
	key
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

const bindingsOf = (path: string) =>
	path
		.split(".")
		.flatMap((part) => /^\{([a-z0-9-]+)\}$/.exec(part)?.[1] ?? []);

/** Referendum results draw each area's Leave share, rebuilt from its votes. */
const isReferendum = (declaration: DatasetDeclaration) => {
	const { fields } = declaration.statistics;
	return (
		typeof fields !== "function" &&
		fields.some((field) => field.measure === "referendum-vote-share")
	);
};

/**
 * A dataset drawn by a display measure, by one of its map views, as
 * election or referendum results, or by its largest category.
 */
const declarationOf = (dataset: string) =>
	DATASET_DECLARATIONS.find(
		(declaration) =>
			declaration.id === dataset &&
			(declaration.display !== undefined ||
				declaration.mapViews !== undefined ||
				declaration.statistics.election !== undefined ||
				declaration.categories !== undefined ||
				isReferendum(declaration)),
	);

/** The id the map asks for when it draws an election's results. */
export const ELECTION_RESULTS = "results";

/** The id the map asks for when it draws a dataset by its categories. */
export const CATEGORIES = "categories";

/** The id the map asks for when it draws a referendum's results. */
export const REFERENDUM_RESULTS = "referendum";

/** What the map draws: an id, a label, and whether a record can draw it. */
type DrawnMeasure = {
	id: string;
	label: string;
	draws: (record: JsonRecord) => boolean;
};

const ageTotal = (record: JsonRecord, key: string) => {
	const ages = record[key];
	return ages && typeof ages === "object" && !Array.isArray(ages)
		? calculateTotal(ages as Record<string, number>)
		: 0;
};

/** A population map view draws from the age totals it reads. */
const viewDraws =
	(view: DisplayMapView) =>
	(record: JsonRecord): boolean =>
		view.value.computed === "genderBalance"
			? ageTotal(record, "males") > 0 && ageTotal(record, "females") > 0
			: ageTotal(record, "total") > 0;

/** Election results draw from the votes each party won in an area. */
const electionDraws = (record: JsonRecord): boolean => {
	const votes = record.partyVotes;
	return (
		!!votes &&
		typeof votes === "object" &&
		!Array.isArray(votes) &&
		Object.values(votes).some(
			(value) => typeof value === "number" && value > 0,
		)
	);
};

/** Categories draw from the count each one holds, nested under its group. */
const categoryDraws = (record: JsonRecord): boolean =>
	Object.values(record).some(
		(group) =>
			!!group &&
			typeof group === "object" &&
			!Array.isArray(group) &&
			Object.values(group).some((entry) => {
				const count = (entry as JsonRecord | null)?.population;
				return typeof count === "number" && count > 0;
			}),
	);

/**
 * Referendum results draw from the votes for each answer. The shares are not
 * converted, as valid votes are published only as a total, so the map
 * rebuilds them from the votes.
 */
const referendumDraws = (record: JsonRecord): boolean =>
	typeof record.leave === "number" &&
	typeof record.remain === "number" &&
	record.leave + record.remain > 0;

const measureOf = (
	declaration: DatasetDeclaration,
	id: string | undefined,
): DrawnMeasure => {
	if (isReferendum(declaration))
		return {
			id: REFERENDUM_RESULTS,
			label: "Referendum results",
			draws: referendumDraws,
		};
	if (declaration.categories && !declaration.display && !declaration.mapViews)
		return {
			id: CATEGORIES,
			label: declaration.categories.label,
			draws: categoryDraws,
		};
	if (!declaration.display && !declaration.mapViews)
		return {
			id: ELECTION_RESULTS,
			label: "Election results",
			draws: electionDraws,
		};
	if (declaration.display) {
		const { measures } = declaration.display;
		const measure =
			measures.find((candidate) => candidate.id === id) ?? measures[0];
		return {
			id: measure.id,
			label: measure.label,
			draws: (record) => {
				const value = valueOf(record, measure.field);
				return value !== null && Number.isFinite(value);
			},
		};
	}
	const views = declaration.mapViews!;
	const view = views.find((candidate) => candidate.id === id) ?? views[0];
	return { id: view.id, label: view.name, draws: viewDraws(view) };
};

/**
 * Authority census datasets and the small-area census table that partitions
 * the same measures. The table's LSOA counts regroup exactly into wards and
 * other targets the authority figures cannot reach, and its measure slugs
 * and member codes match the authority dataset's, so its converted series
 * fill the authority dataset's fields.
 */
const SMALL_AREA_SIBLINGS: Readonly<Record<string, string>> = {
	qualification: "census-2021-ts067",
	"car-availability": "census-2021-ts045",
	"travel-to-work": "census-2021-ts061",
	ethnicity: "census-2021-ts021",
};

const membersOf = (database: ReadOnlyDatabase, id: number) =>
	new Map(
		database
			.prepare(MEMBER_SQL)
			.all(id)
			.map((member) => [
				String(member.dimension),
				{ code: String(member.code), label: String(member.label) },
			]),
	);

const readSeries = (
	database: ReadOnlyDatabase,
	dataset: string,
	target: ScaleTarget,
): ConvertedSeries[] => {
	const { release } = SCALE_TARGETS[target];
	return database
		.prepare(SERIES_SQL)
		.all(dataset, target, release)
		.map((row) => ({
			id: Number(row.id),
			measure: String(row.measure),
			members: membersOf(database, Number(row.id)),
			rule: String(row.rule),
			basis: String(row.basis),
			exact: Number(row.exact) === 1,
			exactShare: Number(row.exact_share),
			coverage: Number(row.coverage),
			aggregation: String(row.aggregation),
			weight: row.weight === null ? undefined : String(row.weight),
		}));
};

/** A model's estimates on the target, read as series no area carries exactly. */
const readModelled = (
	database: ReadOnlyDatabase,
	dataset: string,
	target: ScaleTarget,
): ConvertedSeries[] => {
	const { release } = SCALE_TARGETS[target];
	return database
		.prepare(MODELLED_SQL)
		.all(dataset, target, release)
		.map((row) => ({
			id: Number(row.id),
			measure: String(row.measure),
			members: membersOf(database, Number(row.id)),
			rule: "modelled",
			basis: String(row.label),
			exact: false,
			exactShare: 0,
			coverage: 1,
			modelled: true,
		}));
};

/**
 * The record path each series fills, from the declaration's fields. Fields
 * bound to a period or nesting a dimension twice are left out: a converted
 * series holds one period, and nesting needs the parent the stored member
 * does not carry here.
 */
/**
 * The fields of the part the map draws. Fields that vary by part are read for
 * the part of the year asked for, or, where parts are keyed by something other
 * than a year (life expectancy's `le` and `hle`), for the first declared part.
 */
const fieldsOf = (
	declaration: DatasetDeclaration,
	year: number | undefined,
): readonly DeclaredField[] => {
	const { fields, payload } = declaration.statistics;
	if (typeof fields !== "function") return fields;
	const key = String(year ?? new Date().getFullYear());
	try {
		return fields(key, { year: key });
	} catch {
		const [first] = payload?.parts?.([]) ?? [];
		if (!first) return [];
		try {
			return fields(first.key, first.header);
		} catch {
			return [];
		}
	}
};

const PERIOD_SEGMENT = "{period}";

/** Where a converted series' values go in each record. */
type Placement = {
	path: string[];
	/** For a field keyed by period, the segment written with each period's key. */
	periodBound?: {
		at: number;
		keyOf: (label: string) => string | undefined;
	};
};

const placements = (
	declaration: DatasetDeclaration,
	series: readonly ConvertedSeries[],
	year: number | undefined,
): Map<number, Placement> => {
	const { dimensions, payload } = declaration.statistics;
	const fields = fieldsOf(declaration, year);
	const keyOf = new Map<string, Map<string, string>>();
	const parentOf = new Map<string, Map<string, string>>();
	for (const dimension of dimensions ?? [])
		if (dimension.members) {
			keyOf.set(
				dimension.slug,
				new Map(
					dimension.members.map((member) => [
						member.code ?? memberCode(member.key),
						member.key,
					]),
				),
			);
			parentOf.set(
				dimension.slug,
				new Map(
					dimension.members.flatMap((member) =>
						member.parent ? [[member.key, member.parent]] : [],
					),
				),
			);
		}
	// A binding repeated in a path names the member's ancestors before it,
	// as `{ethnic-group}.{ethnic-group}` is a group then its category.
	const usable = fields.filter((field) => {
		const names = bindingsOf(field.path);
		return names.every(
			(name, index) =>
				names.indexOf(name) === index ||
				(parentOf.get(name)?.size ?? 0) > 0,
		);
	});
	const placed = new Map<number, Placement>();
	for (const one of series) {
		const fitting = usable.filter((field) => {
			const fixed = Object.entries(field.members ?? {});
			const wanted = [
				...new Set(
					bindingsOf(field.path).filter((name) => name !== "period"),
				),
			];
			return (
				field.measure === one.measure &&
				one.members.size === fixed.length + wanted.length &&
				fixed.every(
					([slug, code]) => one.members.get(slug)?.code === code,
				) &&
				wanted.every((slug) => one.members.has(slug))
			);
		});
		const field =
			fitting.length === 1
				? fitting[0]
				: fitting.find((candidate) => candidate.wins);
		if (!field) continue;
		const parts = field.path.split(".");
		const bindingAt = parts.map(
			(part) => /^\{([a-z0-9-]+)\}$/.exec(part)?.[1],
		);
		let unplaced = false;
		const path = parts.map((part, index) => {
			const binding = bindingAt[index];
			if (!binding || binding === "period") return part;
			const member = one.members.get(binding)!;
			let key: string | undefined =
				keyOf.get(binding)?.get(member.code) ?? member.label;
			// Climb one parent for each later slot the same binding fills.
			const later = bindingAt
				.slice(index + 1)
				.filter((name) => name === binding).length;
			for (let step = 0; step < later && key !== undefined; step++)
				key = parentOf.get(binding)?.get(key);
			if (key === undefined) unplaced = true;
			return key ?? part;
		});
		if (unplaced) continue;
		const periodAt = path.indexOf(PERIOD_SEGMENT);
		if (periodAt === -1) {
			placed.set(one.id, { path });
			continue;
		}
		// The key a period label is written under, as the payload names it.
		const periodKeys = payload?.periodKeys ?? [];
		// Year maps reach the browser keyed by year, so converted ones match.
		const keyOfPeriod =
			field.period && !holdsYearMaps(declaration.id)
				? (label: string) =>
						periodKeys.find(
							(candidate) =>
								field.period!(candidate, {}).label === label,
						)
				: (label: string) => label;
		placed.set(one.id, {
			path,
			periodBound: { at: periodAt, keyOf: keyOfPeriod },
		});
	}
	return placed;
};

const place = (record: JsonRecord, path: readonly string[], value: number) => {
	let node = record;
	for (const key of path.slice(0, -1)) {
		const child = node[key];
		if (child === undefined || child === null || typeof child !== "object")
			node[key] = {};
		node = node[key] as JsonRecord;
	}
	node[path[path.length - 1]] = value;
};

/** Fills each computed field named by a plain path, in declared order. */
const compute = (
	declaration: DatasetDeclaration,
	code: string,
	record: JsonRecord,
) => {
	for (const [pattern, rule] of Object.entries(
		declaration.statistics.computed ?? {},
	)) {
		if (pattern.includes("{")) continue;
		const path = pattern.split(".");
		// A rule fills a field only where no converted value was placed.
		if (
			path.reduce<Json | undefined>(
				(node, key) =>
					node && typeof node === "object" && !Array.isArray(node)
						? node[key]
						: undefined,
				record,
			) !== undefined
		)
			continue;
		let value: number | null | undefined;
		try {
			value = rule(record, path, {
				code,
				header: {},
				dataset: () => {
					throw new Error("not available for converted records");
				},
			});
		} catch {
			continue;
		}
		if (typeof value === "number" && Number.isFinite(value))
			place(record, path, value);
	}
};

/**
 * The period drawn for the year asked for. Without an exact match it falls
 * back to the latest period, unless `exact` is set: a conversion onto a newer
 * vintage of the dataset's own boundaries holds only the years published on
 * older vintages, and another year's values there would be wrong.
 */
const periodFor = (
	database: ReadOnlyDatabase,
	series: readonly ConvertedSeries[],
	year: number | undefined,
	exact: boolean,
): string | null => {
	const labels = new Set<string>();
	for (const one of series)
		for (const row of database.prepare(PERIOD_SQL).all(one.id))
			labels.add(String(row.label));
	const sorted = [...labels].sort();
	if (sorted.length === 0) return null;
	const wanted =
		year === undefined
			? undefined
			: sorted.findLast((label) => label.startsWith(String(year)));
	return wanted ?? (exact ? null : sorted[sorted.length - 1]);
};

type Built = {
	values: ConvertedValues;
	used: ConvertedSeries[];
	/** Share of the target's areas with a drawn record, 0 to 1. */
	coverage: number;
};

/** Records from one source of series: the first candidate that fills the map fields. */
const buildFrom = (
	database: ReadOnlyDatabase,
	declaration: DatasetDeclaration,
	measure: DrawnMeasure,
	target: ScaleTarget,
	year: number | undefined,
	candidates: ConvertedSeries[][],
): Built | { reason: string } => {
	if (candidates.every((series) => series.length === 0))
		return {
			reason: "The build holds no conversion of this dataset onto these boundaries.",
		};
	let series: ConvertedSeries[] = [];
	let placed: ReturnType<typeof placements> = new Map();
	for (const candidate of candidates) {
		series = candidate;
		placed = placements(declaration, candidate, year);
		if (placed.size > 0) break;
	}
	const used = series.filter((one) => placed.has(one.id));
	if (used.length === 0)
		return {
			reason: "None of this dataset's converted series fill its map fields.",
		};
	const sameType = target === declaration.boundary.type;
	// A year the dataset publishes is never answered with another year's
	// values, which would draw, say, a 2024 election under a 2010 heading.
	const period = periodFor(
		database,
		used,
		year,
		sameType ||
			(year !== undefined &&
				yearsOf(database, declaration.id).includes(year)),
	);
	if (period === null)
		return { reason: "This year has no conversion onto these boundaries." };
	const records = new Map<string, JsonRecord>();
	const estimated: Record<string, number> = {};
	for (const one of used) {
		const { path, periodBound } = placed.get(one.id)!;
		const fill = (code: string, at: readonly string[], value: number) => {
			let record = records.get(code);
			if (!record) records.set(code, (record = {}));
			place(record, at, value);
		};
		if (periodBound) {
			// A field keyed by period holds every period up to the one drawn.
			for (const row of database
				.prepare(PERIODS_OBSERVATION_SQL)
				.all(one.id, period)) {
				const key = periodBound.keyOf(String(row.label));
				if (key === undefined) continue;
				const at = path.with(periodBound.at, key);
				fill(String(row.code), at, Number(row.value));
			}
		} else
			for (const row of database
				.prepare(OBSERVATION_SQL)
				.all(one.id, period))
				fill(String(row.code), path, Number(row.value));
		if (one.modelled)
			// A model estimates every area it fills.
			for (const code of records.keys()) estimated[code] = 1;
		else if (!one.exact)
			for (const row of database
				.prepare(ESTIMATE_SQL)
				.all(one.id, period)) {
				const code = String(row.code);
				estimated[code] = Math.max(
					estimated[code] ?? 0,
					Number(row.share),
				);
			}
	}
	const kept: Record<string, JsonRecord> = {};
	const fixedText = declaration.categories
		? declaration.statistics.payload?.fill
		: undefined;
	for (const [code, record] of records) {
		compute(declaration, code, record);
		fixedText?.(record, code, {});
		if (measure.draws(record)) kept[code] = record;
	}
	if (Object.keys(kept).length === 0)
		return {
			reason: `${measure.label} cannot be rebuilt here: the parts it needs were not converted onto these boundaries.`,
		};
	for (const code of Object.keys(estimated))
		if (!(code in kept)) delete estimated[code];
	// Only the fields a measure colours the map by, as only their colour
	// range depends on the size of the areas.
	const drawnFields = new Set(
		declaration.display?.measures.flatMap((one) =>
			typeof one.field === "string" ? [one.field] : [],
		),
	);
	const sums = [
		...new Set(
			used
				.filter((one) => one.aggregation === "sum")
				.map((one) => placed.get(one.id)!.path.join(".")),
		),
	].filter((field) => drawnFields.has(field));
	const { release, boundaryYear } = SCALE_TARGETS[target];
	return {
		coverage: coveredOf(database, target, Object.keys(kept).length),
		values: {
			geography: target,
			release,
			boundaryYear,
			period,
			records: kept,
			estimated,
			...(sums.length > 0 && { sums }),
		},
		used,
	};
};

const coveredOf = (
	database: ReadOnlyDatabase,
	target: ScaleTarget,
	drawn: number,
) => {
	const { release } = SCALE_TARGETS[target];
	const areas = Number(
		database.prepare(AREA_COUNT_SQL).get(target, release)?.areas ?? 0,
	);
	return areas > 0 ? Math.min(1, drawn / areas) : 0;
};

/**
 * Local elections are staggered: a council elects all its wards one year, or
 * a third of its seats each year, and different councils vote in different
 * years, so a single year's results cover few whole authorities. The latest
 * view draws each ward's most recent result within an electoral cycle of the
 * year asked for, and sums those onto the larger areas each ward falls in.
 */
const ELECTORAL_CYCLE_YEARS = 4;

/**
 * The share of an area's wards that may lack a result before it is left
 * empty. Most ITL regions have a few: the City of London, wards
 * with new boundaries no earlier result regroups into, and Welsh wards
 * returned unopposed. The region is drawn from the rest, so its shares hold
 * but its counts fall short.
 */
const MISSING_WARDS_ALLOWED: Partial<Record<ScaleTarget, number>> = {
	ceremonialCounty: 0.11,
	itl2: 0.11,
	itl1: 0.11,
};

/** Authority codes are the same in the 2026 ward lookup and the 2025 one the larger areas hang from. */
const LOOKUP_AUTHORITIES = "2025-12-uk-bgc";

type Step = readonly [
	from: readonly [geography: string, release: string],
	to: readonly [geography: string, release: string],
];

const WARD_TO_AUTHORITY: Step = [
	["ward", SCALE_TARGETS.ward.release],
	["localAuthority", SCALE_TARGETS.localAuthority.release],
];
const AUTHORITY_TO = (target: ScaleTarget): Step => [
	["localAuthority", LOOKUP_AUTHORITIES],
	[target, SCALE_TARGETS[target].release],
];
const ITL3_TO_ITL2: Step = [
	["itl3", SCALE_TARGETS.itl3.release],
	["itl2", SCALE_TARGETS.itl2.release],
];
const ITL2_TO_ITL1: Step = [
	["itl2", SCALE_TARGETS.itl2.release],
	["itl1", SCALE_TARGETS.itl1.release],
];

/** The lookups that take a 2026 ward to each target, in order. */
const LATEST_CHAINS: Partial<Record<ScaleTarget, readonly Step[]>> = {
	ward: [],
	localAuthority: [WARD_TO_AUTHORITY],
	countyAndUnitaryAuthority: [
		WARD_TO_AUTHORITY,
		AUTHORITY_TO("countyAndUnitaryAuthority"),
	],
	itl3: [WARD_TO_AUTHORITY, AUTHORITY_TO("itl3")],
	ceremonialCounty: [WARD_TO_AUTHORITY, AUTHORITY_TO("ceremonialCounty")],
	itl2: [WARD_TO_AUTHORITY, AUTHORITY_TO("itl3"), ITL3_TO_ITL2],
	itl1: [WARD_TO_AUTHORITY, AUTHORITY_TO("itl3"), ITL3_TO_ITL2, ITL2_TO_ITL1],
};

/** Filtering on the hierarchy's release columns reads only the crosswalks between the two releases. */
const LINK_SQL = `SELECT ca.code AS child, pa.code AS parent
	FROM area_release cr
	JOIN area_release pr
	JOIN area_hierarchy h ON h.child_release_id = cr.id AND h.parent_release_id = pr.id
	JOIN area_version cv ON cv.id = h.child_version_id
	JOIN area ca ON ca.id = cv.area_id
	JOIN area_version pv ON pv.id = h.parent_version_id
	JOIN area pa ON pa.id = pv.area_id
	WHERE cr.geography = ? AND cr.release = ? AND pr.geography = ? AND pr.release = ?`;

const AREA_CODES_SQL = `SELECT a.code
	FROM area_version v
	JOIN area_release r ON r.id = v.release_id
	JOIN area a ON a.id = v.area_id
	WHERE r.geography = ? AND r.release = ?`;

const WINDOW_OBSERVATION_SQL = `SELECT a.code, p.label, o.value
	FROM observation o
	JOIN period p ON p.id = o.period_id
	JOIN area_version v ON v.id = o.area_version_id
	JOIN area a ON a.id = v.area_id
	WHERE o.series_id = ? AND p.label >= ? AND p.label <= ? AND o.value IS NOT NULL`;

const WINDOW_ESTIMATE_SQL = `SELECT a.code, p.label, e.estimated_share AS share
	FROM series_estimate e
	JOIN period p ON p.id = e.period_id
	JOIN area_version v ON v.id = e.area_version_id
	JOIN area a ON a.id = v.area_id
	WHERE e.series_id = ? AND p.label >= ? AND p.label <= ? AND e.estimated_share > 0`;

/**
 * The target area each 2026 ward falls in. A ward reaching more than one,
 * through an authority split between two, leaves each of them incomplete.
 */
const wardTargets = (
	database: ReadOnlyDatabase,
	chain: readonly Step[],
): { targetOf: Map<string, string>; split: Set<string> } => {
	const wards = database
		.prepare(AREA_CODES_SQL)
		.all("ward", SCALE_TARGETS.ward.release)
		.map((row) => String(row.code));
	let reached = new Map(wards.map((ward) => [ward, new Set([ward])]));
	for (const [
		[fromGeography, fromRelease],
		[toGeography, toRelease],
	] of chain) {
		const parents = new Map<string, string[]>();
		for (const row of database
			.prepare(LINK_SQL)
			.all(fromGeography, fromRelease, toGeography, toRelease)) {
			const child = String(row.child);
			parents.set(child, [
				...(parents.get(child) ?? []),
				String(row.parent),
			]);
		}
		reached = new Map(
			[...reached].map(([ward, codes]) => [
				ward,
				new Set([...codes].flatMap((code) => parents.get(code) ?? [])),
			]),
		);
	}
	const targetOf = new Map<string, string>();
	const split = new Set<string>();
	for (const [ward, codes] of reached)
		if (codes.size === 1) targetOf.set(ward, [...codes][0]);
		else for (const code of codes) split.add(code);
	return { targetOf, split };
};

/**
 * A record path the latest view fills, and how it combines across wards.
 * Several converted series, one per source ward vintage, fill the same path.
 */
type LatestField = {
	path: string[];
	aggregation?: string;
	/** The path of the count a mean is weighted by. */
	weight?: string;
};

/** Each ward's values from its latest election in the window, by record path. */
type WardResult = {
	period: string;
	values: Map<string, number>;
	estimated: number;
};

const latestWardResults = (
	database: ReadOnlyDatabase,
	used: readonly ConvertedSeries[],
	pathOf: ReadonlyMap<number, string>,
	from: string,
	to: string,
): Map<string, WardResult> => {
	const byWard = new Map<string, Map<string, Map<string, number>>>();
	for (const one of used)
		for (const row of database
			.prepare(WINDOW_OBSERVATION_SQL)
			.all(one.id, from, to)) {
			const code = String(row.code);
			const label = String(row.label);
			let periods = byWard.get(code);
			if (!periods) byWard.set(code, (periods = new Map()));
			let values = periods.get(label);
			if (!values) periods.set(label, (values = new Map()));
			values.set(pathOf.get(one.id)!, Number(row.value));
		}
	const results = new Map<string, WardResult>();
	for (const [code, periods] of byWard) {
		const period = [...periods.keys()].sort().at(-1)!;
		results.set(code, {
			period,
			values: periods.get(period)!,
			estimated: 0,
		});
	}
	for (const one of used)
		if (!one.exact)
			for (const row of database
				.prepare(WINDOW_ESTIMATE_SQL)
				.all(one.id, from, to)) {
				const result = results.get(String(row.code));
				if (result?.period === String(row.label))
					result.estimated = Math.max(
						result.estimated,
						Number(row.share),
					);
			}
	return results;
};

/**
 * One area's values from its wards' results: counts are summed, and a mean
 * is weighted by the measure it names, over the wards that hold both.
 */
const combine = (
	fields: ReadonlyMap<string, LatestField>,
	results: readonly WardResult[],
): Map<string, number> => {
	const combined = new Map<string, number>();
	for (const [key, field] of fields) {
		if (field.aggregation === "sum") {
			let total = 0;
			let any = false;
			for (const { values } of results) {
				const value = values.get(key);
				if (value === undefined) continue;
				total += value;
				any = true;
			}
			if (any) combined.set(key, total);
			continue;
		}
		if (field.aggregation !== "weighted_mean" || !field.weight) continue;
		// A rate over the wards that publish it and its weight.
		let weighted = 0;
		let weights = 0;
		for (const { values } of results) {
			const value = values.get(key);
			const by = values.get(field.weight);
			if (value === undefined || by === undefined) continue;
			weighted += value * by;
			weights += by;
		}
		if (weights > 0) combined.set(key, weighted / weights);
	}
	return combined;
};

/** The weight a ward's estimated share carries in its area's: its votes. */
const votesOf = (record: JsonRecord) =>
	typeof record.totalVotes === "number" && record.totalVotes > 0
		? record.totalVotes
		: 1;

/**
 * Each ward's latest local election result up to the year asked for, on the
 * 2026 wards or summed onto the areas they nest in. An area is drawn only
 * where every one of its wards has a result, or all but the few its target
 * allows.
 */
const buildLatest = (
	database: ReadOnlyDatabase,
	declaration: DatasetDeclaration,
	measure: DrawnMeasure,
	target: ScaleTarget,
	year: number | undefined,
): Built | { reason: string } | undefined => {
	const chain = LATEST_CHAINS[target];
	if (declaration.statistics.election?.kind !== "local" || !chain)
		return undefined;
	const series = readSeries(database, declaration.id, "ward");
	const placed = placements(declaration, series, year);
	const used = series.filter(
		(one) => placed.has(one.id) && !placed.get(one.id)!.periodBound,
	);
	if (used.length === 0) return undefined;
	const pathOf = new Map(
		used.map((one) => [one.id, placed.get(one.id)!.path.join(".")]),
	);
	const fields = new Map<string, LatestField>();
	for (const one of used) {
		const weight = used.find(
			(other) =>
				other.measure === one.weight &&
				other.members.size === 0 &&
				other.aggregation === "sum",
		);
		fields.set(pathOf.get(one.id)!, {
			path: placed.get(one.id)!.path,
			aggregation: one.aggregation,
			weight: weight && pathOf.get(weight.id),
		});
	}
	const to = year ?? new Date().getFullYear();
	const results = latestWardResults(
		database,
		used,
		pathOf,
		String(to - ELECTORAL_CYCLE_YEARS),
		`${to}-12-31`,
	);
	if (results.size === 0)
		return {
			reason: "No ward has a result in the four years to this one.",
		};
	const recordOf = (code: string, values: Map<string, number>) => {
		const record: JsonRecord = {};
		for (const [key, { path }] of fields) {
			const value = values.get(key);
			if (value !== undefined) place(record, path, value);
		}
		compute(declaration, code, record);
		return record;
	};
	const wardRecords = new Map(
		[...results].map(([code, result]) => [
			code,
			recordOf(code, result.values),
		]),
	);
	const { targetOf, split } = wardTargets(database, chain);
	const wardsOf = new Map<string, string[]>();
	for (const [ward, code] of targetOf)
		if (!split.has(code))
			wardsOf.set(code, [...(wardsOf.get(code) ?? []), ward]);
	const kept: Record<string, JsonRecord> = {};
	const estimated: Record<string, number> = {};
	let latest = "";
	for (const [code, wards] of wardsOf) {
		const resulted = wards.filter((ward) => results.has(ward));
		if (
			wards.length - resulted.length >
			wards.length * (MISSING_WARDS_ALLOWED[target] ?? 0)
		)
			continue;
		const record =
			target === "ward"
				? wardRecords.get(code)!
				: recordOf(
						code,
						combine(
							fields,
							resulted.map((ward) => results.get(ward)!),
						),
					);
		if (!measure.draws(record)) continue;
		kept[code] = record;
		let votes = 0;
		let estimatedVotes = 0;
		for (const ward of resulted) {
			const result = results.get(ward)!;
			const weight = votesOf(wardRecords.get(ward)!);
			votes += weight;
			estimatedVotes += weight * result.estimated;
			if (result.period > latest) latest = result.period;
		}
		if (estimatedVotes > 0) estimated[code] = estimatedVotes / votes;
	}
	if (Object.keys(kept).length === 0)
		return {
			reason: "No area here has a result in every ward in the four years to this one.",
		};
	const { release, boundaryYear } = SCALE_TARGETS[target];
	return {
		coverage: coveredOf(database, target, Object.keys(kept).length),
		values: {
			geography: target,
			release,
			boundaryYear,
			period: latest,
			records: kept,
			estimated,
		},
		used: used.map((one) => ({ ...one, rule: "latest" })),
	};
};

/**
 * The latest results per ward, with each area that held an election in the
 * year asked for, such as a county's divisions, drawn from that election.
 */
const overlaid = (
	database: ReadOnlyDatabase,
	target: ScaleTarget,
	latest: Built,
	year: Built,
): Built => {
	const codes = Object.keys(year.values.records);
	if (codes.length === 0) return latest;
	const estimated = { ...latest.values.estimated };
	for (const code of codes) {
		delete estimated[code];
		const share = year.values.estimated[code];
		if (share !== undefined) estimated[code] = share;
	}
	const records = { ...latest.values.records, ...year.values.records };
	return {
		coverage: coveredOf(database, target, Object.keys(records).length),
		values: {
			...latest.values,
			period:
				year.values.period > latest.values.period
					? year.values.period
					: latest.values.period,
			records,
			estimated,
		},
		used: [...latest.used, ...year.used],
	};
};

/**
 * The dataset's converted series, and an open model's estimates where the
 * build holds one. The source covering more areas is drawn, and the other
 * fills the areas it leaves empty for the same period, so areas that regroup
 * exactly keep their summed values beside the model's.
 */
const build = (
	database: ReadOnlyDatabase,
	declaration: DatasetDeclaration,
	measure: DrawnMeasure,
	target: ScaleTarget,
	year: number | undefined,
): Built | { reason: string } => {
	const sibling = SMALL_AREA_SIBLINGS[declaration.id];
	const converted = buildFrom(database, declaration, measure, target, year, [
		readSeries(database, declaration.id, target),
		...(sibling ? [readSeries(database, sibling, target)] : []),
	]);
	const latest = buildLatest(database, declaration, measure, target, year);
	if (latest && "reason" in converted) return latest;
	if (
		latest &&
		"values" in latest &&
		!("reason" in converted) &&
		latest.coverage > converted.coverage
	)
		return overlaid(database, target, latest, converted);
	const modelledSeries = readModelled(database, declaration.id, target);
	if (modelledSeries.length === 0) return converted;
	const modelled = buildFrom(database, declaration, measure, target, year, [
		modelledSeries,
	]);
	if ("reason" in modelled) return converted;
	if ("reason" in converted) return modelled;
	const [first, second] =
		modelled.coverage > converted.coverage
			? [modelled, converted]
			: [converted, modelled];
	if (first.values.period !== second.values.period) return first;
	const records = { ...first.values.records };
	const estimated = { ...first.values.estimated };
	let filled = false;
	for (const [code, record] of Object.entries(second.values.records))
		if (!(code in records)) {
			records[code] = record;
			filled = true;
			const share = second.values.estimated[code];
			if (share !== undefined) estimated[code] = share;
		}
	if (!filled) return first;
	return {
		coverage: coveredOf(database, target, Object.keys(records).length),
		values: { ...first.values, records, estimated },
		used: [...first.used, ...second.used],
	};
};

const notchOf = (
	target: ScaleTarget,
	built: Built | { reason: string },
): ScaleNotch => {
	if ("reason" in built)
		return {
			geography: target,
			state: "unavailable",
			reason: built.reason,
		};
	const { used, coverage } = built;
	const exactShare = Math.min(...used.map((one) => one.exactShare));
	return {
		geography: target,
		state: used.every((one) => one.exact) ? "exact" : "estimated",
		exactShare,
		// Each series covers only its own members' areas, such as one
		// party's candidates, so the drawn records give the coverage.
		coverage,
		rules: [...new Set(used.map((one) => one.rule))].sort(),
		bases: used.every((one) => one.exact)
			? []
			: [...new Set(used.map((one) => one.basis))].sort(),
	};
};

/** Answers kept per database generation. */
const memo = new Map<string, unknown>();
let memoGeneration: number | undefined;
const MAX_MEMO = 128;

const remembered = <T>(
	database: ReadOnlyDatabase,
	key: string,
	compute: () => T,
): T => {
	if (memoGeneration !== database.generation) {
		memo.clear();
		memoGeneration = database.generation;
	}
	if (memo.has(key)) return memo.get(key) as T;
	const value = compute();
	memo.set(key, value);
	if (memo.size > MAX_MEMO) memo.delete(memo.keys().next().value!);
	return value;
};

export type ConversionRequest = {
	dataset: string;
	measure?: string;
	year?: number;
};

const withDatabase = <T>(run: (database: ReadOnlyDatabase) => T): T => {
	const database = openReadOnlyDatabase(databasePath());
	try {
		return run(database);
	} finally {
		database.release();
	}
};

const builtFor = (
	database: ReadOnlyDatabase,
	request: ConversionRequest,
	target: ScaleTarget,
) => {
	const declaration = declarationOf(request.dataset);
	if (!declaration) return undefined;
	const measure = measureOf(declaration, request.measure);
	return remembered(
		database,
		JSON.stringify([declaration.id, measure.id, request.year, target]),
		() => build(database, declaration, measure, target, request.year),
	);
};

const manifestOf = (
	database: ReadOnlyDatabase,
	declaration: DatasetDeclaration,
	request: ConversionRequest,
): ConversionManifest => {
	const measure = measureOf(declaration, request.measure);
	// A target of the dataset's own type is a newer vintage of its
	// boundaries, reached only for the years published on older ones.
	const targets = Object.keys(SCALE_TARGETS) as ScaleTarget[];
	const built = targets.map(
		(target) => [target, builtFor(database, request, target)!] as const,
	);
	return {
		dataset: declaration.id,
		measure: measure.id,
		period:
			built.flatMap(([, one]) =>
				"values" in one ? [one.values.period] : [],
			)[0] ?? null,
		notches: built.map(([target, one]) => notchOf(target, one)),
	};
};

/** Each converted target's state for a dataset's measure, or undefined for an unknown dataset. */
export const conversionManifest = (
	request: ConversionRequest,
): ConversionManifest | undefined =>
	withDatabase((database) => {
		const declaration = declarationOf(request.dataset);
		return declaration && manifestOf(database, declaration, request);
	});

/** The years a dataset publishes observations for, from the build's coverage. */
const YEARS_SQL = `SELECT DISTINCT substr(p.label, 1, 4) AS year
	FROM series s
	JOIN dataset d ON d.id = s.dataset_id
	JOIN series_coverage c ON c.series_id = s.id
	JOIN period p ON p.id = c.period_id
	WHERE d.slug = ? AND s.method = 'published'`;

const yearsCache = new WeakMap<ReadOnlyDatabase, Map<string, number[]>>();

/** The years a dataset has observations for, ascending. */
const yearsOf = (database: ReadOnlyDatabase, dataset: string): number[] => {
	let byDataset = yearsCache.get(database);
	if (!byDataset) yearsCache.set(database, (byDataset = new Map()));
	let years = byDataset.get(dataset);
	if (!years) {
		years = database
			.prepare(YEARS_SQL)
			.all(dataset)
			.map((row) => String(row.year))
			.filter((year) => /^\d{4}$/.test(year))
			.map(Number)
			.sort((a, b) => a - b);
		byDataset.set(dataset, years);
	}
	return years;
};

/** The measures the map can ask a declared dataset for. */
const measureIdsOf = (declaration: DatasetDeclaration): string[] => {
	if (declaration.display)
		// Records reached through another geography's lookup are not drawn
		// on the scale.
		return declaration.display.recordsVia
			? []
			: declaration.display.measures.map((measure) => measure.id);
	if (declaration.mapViews)
		return declaration.mapViews.map((view) => view.id);
	return [measureOf(declaration, undefined).id];
};

/** The datasets the boundary scale can draw. */
export const convertibleDatasets = (): string[] =>
	DATASET_DECLARATIONS.filter(
		(declaration) => declarationOf(declaration.id) === declaration,
	).map((declaration) => declaration.id);

/**
 * Every manifest of a dataset, for each measure the map can draw and each
 * year the build holds it for, along with the latest. A year not listed is
 * still answered by `conversionManifest`.
 */
export const conversionManifests = (
	dataset: string,
): ConversionManifests | undefined =>
	withDatabase((database) => {
		const declaration = declarationOf(dataset);
		if (!declaration) return undefined;
		const years = yearsOf(database, dataset);
		const manifests: ConversionManifests["manifests"] = {};
		for (const measure of measureIdsOf(declaration))
			for (const year of [undefined, ...years]) {
				const { period, notches } = manifestOf(database, declaration, {
					dataset,
					measure,
					year,
				});
				manifests[manifestKey(measure, year)] = { period, notches };
			}
		return { dataset, manifests };
	});

/** A dataset's measure on one converted target, or a reason it has none. */
export const convertedValues = (
	request: ConversionRequest,
	target: ScaleTarget,
): ConvertedValues | { reason: string } | undefined =>
	withDatabase((database) => {
		const built = builtFor(database, request, target);
		if (!built) return undefined;
		return "reason" in built ? built : built.values;
	});
