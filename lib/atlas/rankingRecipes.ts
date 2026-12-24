import {
	medianAge,
	ageShare,
	ethnicGroups,
} from "@uk-data-atlas/catalogue/place-facts";
export {
	medianAge,
	ageShare,
	ethnicGroups,
} from "@uk-data-atlas/catalogue/place-facts";
import type { DisplayFormat } from "@uk-data-atlas/datasets";
import { gazetteer } from "@/lib/data/gazetteer/static";
import localAuthorityCounty from "@/lib/data/boundaries/localAuthorityCounty.json";

/**
 * How a ranking page reads a map's data, where the map's own colouring is not
 * enough: a value of its own, areas rolled up into councils, or columns that
 * add context such as a change over time or a rate per resident. Compiled by
 * `scripts/build-seo-data.mts` in `pnpm build`; a page renders only the
 * stored numbers.
 */

export type RankingLevel =
	| "localAuthority"
	| "countyAndUnitaryAuthority"
	| "ward"
	| "division"
	| "constituency"
	| "itl3"
	| "icb";

export type DataRecord = Record<string, unknown>;

export type Edition = {
	id?: string;
	year?: number;
	data: Record<string, DataRecord>;
};

export type Editions = Record<string, Edition>;

/** A dated edition, as the context hands them out. */
export type DatedEdition = Edition & { year: number };

export type RankingRow = {
	code: string;
	name: string;
	/**
	 * The local authority a ward or constituency sits in, or most of it does;
	 * the authority itself otherwise.
	 */
	district: string;
	value: number;
	record: DataRecord;
	/** The councils an area covers, for areas made of several. */
	within?: string[];
};

export type RankingContext = {
	year: number;
	edition: DatedEdition;
	/** The newest edition before this one, when the file holds one. */
	previous?: DatedEdition;
	/** The oldest edition the file holds, when it is not this one. */
	first?: DatedEdition;
	/** Every dated edition the file holds, oldest first. */
	editions: readonly DatedEdition[];
	/** Other compiled datasets the recipe reads, by name. */
	inputs: Readonly<Record<string, unknown>>;
	/** A code's ranked value in another edition, worked out as for this one. */
	valueIn(edition: Edition, code: string): number | null;
};

/** How a column's numbers read. The page holds the functions; the file the name. */
export type ColumnFormat =
	| "percent"
	| "signedPercent"
	| "signedPoints"
	| "count"
	| "years"
	| "micrograms"
	| "squareKm"
	/** A name, such as the winning party. */
	| "text";

export type RankingColumn = {
	/** Null when the data cannot fill the column, which then is left off. */
	label: string | ((context: RankingContext) => string | null);
	value: (row: RankingRow, context: RankingContext) => number | string | null;
	format: ColumnFormat;
};

export type RankingRecipe = {
	/** Defaults to the map's own boundary type. */
	level?: RankingLevel;
	/** Compiled datasets read alongside the map's own, by file name. */
	inputs?: readonly string[];
	/** The ranked value, where it is not the map's colour. */
	value?: (
		record: DataRecord,
		code: string,
		edition: Edition,
		inputs: Readonly<Record<string, unknown>>,
	) => number | null;
	/** Areas built some other way, such as neighbourhoods rolled up. */
	rows?: (context: RankingContext) => RankingRow[];
	columns?: readonly RankingColumn[];
	/**
	 * Whether the map's earlier periods are ranked too. Their areas may be
	 * older boundaries, which today's councils do not neatly hold, so only
	 * the UK and its nations rank them.
	 */
	earlierPeriods?: boolean;
	/**
	 * The ranking's title, where the map's latest period would mislead, as
	 * when its areas come from different years.
	 */
	title?: string;
	/**
	 * The map whose data this ranks, where a map holds more than one ranking:
	 * the recipe's key is then the ranking's slug and its title the name.
	 */
	of?: string;
	/**
	 * The dataset this ranks, by its declaration's id, where no map shows it:
	 * the recipe's key is then the ranking's slug and its title the name.
	 */
	dataset?: string;
	/**
	 * Whether the file's councils are moved onto today's codes, those since
	 * merged added together. Only for records made of counts.
	 */
	currentCouncils?: true;
	/** What a reader should know before comparing areas, for the page. */
	note?: string;
	/**
	 * What the value column measures, where neither the dataset's declaration
	 * nor the map's name says.
	 */
	label?: string;
	/**
	 * How a value reads in the table, where the dataset declares no ranking
	 * format. A map's legend rounds for a key ("1k GWh"); a table must not.
	 */
	format?: DisplayFormat;
};

const num = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) ? value : null;

const share = (part: number | null, total: number | null) =>
	part === null || !total ? null : (part / total) * 100;

const sumValues = (values: unknown) =>
	values && typeof values === "object"
		? Object.values(values).reduce<number>(
				(sum, value) => sum + (num(value) ?? 0),
				0,
			)
		: 0;

const field =
	(...path: string[]) =>
	(record: DataRecord) => {
		let value: unknown = record;
		for (const key of path)
			value =
				value && typeof value === "object"
					? (value as DataRecord)[key]
					: undefined;
		return num(value);
	};

/** "Bristol, City of" reads as "Bristol", as the council's place does. */
export const councilName = (name: string) =>
	name.replace(/, (City|County) of$/, "");

// Columns ------------------------------------------------------------------

/** The change in the ranked value since an earlier edition of the file. */
const changeSince = (
	kind: "percent" | "points",
	from: "previous" | "first" = "previous",
): RankingColumn => ({
	label: (context) => {
		const base = from === "previous" ? context.previous : context.first;
		return base ? `Change since ${base.year}` : null;
	},
	value: (row, context) => {
		const base = from === "previous" ? context.previous : context.first;
		const before = base ? context.valueIn(base, row.code) : null;
		return change(kind, row.value, before);
	},
	format: kind === "points" ? "signedPoints" : "signedPercent",
});

/** The change since the year before, read from a series inside each record. */
const changeOnYearBefore = (
	kind: "percent" | "points",
	read: (record: DataRecord, year: number) => number | null,
): RankingColumn => ({
	label: (context) => `Change since ${context.year - 1}`,
	value: (row, context) =>
		change(
			kind,
			read(row.record, context.year),
			read(row.record, context.year - 1),
		),
	format: kind === "points" ? "signedPoints" : "signedPercent",
});

function change(
	kind: "percent" | "points",
	now: number | null,
	before: number | null,
) {
	if (now === null || before === null) return null;
	if (kind === "points") return now - before;
	return before === 0 ? null : ((now - before) / before) * 100;
}

const column = (
	label: string,
	format: ColumnFormat,
	value: (record: DataRecord, row: RankingRow) => number | string | null,
): RankingColumn => ({ label, format, value: (row) => value(row.record, row) });

const per100k = column("Per 100,000 residents", "count", (record) =>
	field("metrics", "per100kPopulation")(record),
);

/** The people of `fromAge` and over in a record's counts by single year of age. */
const peopleFrom = (ages: unknown, fromAge: number) =>
	ages && typeof ages === "object"
		? Object.entries(ages).reduce<number>(
				(sum, [age, count]) =>
					Number(age) >= fromAge ? sum + (num(count) ?? 0) : sum,
				0,
			)
		: 0;

/**
 * Residents of each council, of `fromAge` and over, in the newest population
 * year up to `year`.
 */
function residents(
	{ inputs, year: until }: Pick<RankingContext, "inputs" | "year">,
	code: string,
	fromAge = 0,
) {
	const editions = inputs["population-uk"] as Editions;
	let best: { year: number; total: number } | null = null;
	for (const edition of Object.values(editions)) {
		const year = edition.year ?? 0;
		if (year > until || (best && year <= best.year)) continue;
		const record = edition.data[code] ?? currentCouncils(edition)[code];
		if (record) best = { year, total: peopleFrom(record.total, fromAge) };
	}
	return best?.total || null;
}

/**
 * Whether a row is one of several former councils its successor replaced, so
 * the successor's residents are not its own.
 */
const isPartOfSuccessor = (row: RankingRow, context: RankingContext) =>
	row.code !== row.district &&
	successorCouncil(row.code) === row.district &&
	Object.keys(context.edition.data).some(
		(code) =>
			code !== row.code &&
			code !== row.district &&
			successorCouncil(code) === row.district,
	);

const perThousand = (label: string, fromAge = 0): RankingColumn => ({
	label,
	format: "count",
	value: (row, context) => {
		if (isPartOfSuccessor(row, context)) return null;
		const people = residents(context, row.district, fromAge);
		return people ? (row.value / people) * 1000 : null;
	},
});

const perThousandResidents = perThousand("Per 1,000 residents");

/** A count in the record as a rate of the council's residents that year. */
const rateOfResidents =
	(count: string, per: number): NonNullable<RankingRecipe["value"]> =>
	(record, code, { year }, inputs) => {
		const events = num(record[count]);
		const people = year ? residents({ inputs, year }, code) : null;
		return events === null || !people ? null : (events / people) * per;
	};

const allResidents = (record: DataRecord) =>
	peopleFrom(record.total, 0) || null;

/** Median annual pay's change on the year before, as published. */
const payChange: RankingColumn = {
	label: (context) => `Change since ${context.year - 1}`,
	format: "signedPercent",
	value: (row) => field("annual", "medianPercentageChange")(row.record),
};

const breakdownShare = (label: string, ...keys: string[]) =>
	column(label, "percent", (record) => {
		const breakdown = record.breakdown as DataRecord | undefined;
		if (!breakdown) return null;
		return share(
			keys.reduce((sum, key) => sum + (num(breakdown[key]) ?? 0), 0),
			num(breakdown.total),
		);
	});

// Councils from older boundaries ------------------------------------------

let councilsNow: Set<string> | undefined;

/**
 * The current council a council now lies in: itself, or for a former council,
 * its successor, so a ranking on older codes still files each area under a
 * place's current members. Every English merger
 * since 2009 joined whole councils, and Scotland's 2018 recodes kept their
 * boundaries, so the successor is the smallest current council whose extent
 * holds the old one's.
 */
export function successorCouncil(code: string): string | null {
	councilsNow ??= new Set(gazetteer.currentCouncilCodes());
	if (councilsNow.has(code)) return code;
	const old = gazetteer.get(code)?.bbox;
	if (!old) return null;
	const slack = 0.01;
	let best: { code: string; size: number } | null = null;
	for (const candidate of councilsNow) {
		if (candidate[0] !== code[0]) continue;
		const box = gazetteer.get(candidate)?.bbox;
		if (
			!box ||
			box[0] > old[0] + slack ||
			box[1] > old[1] + slack ||
			box[2] < old[2] - slack ||
			box[3] < old[3] - slack
		)
			continue;
		const size = (box[2] - box[0]) * (box[3] - box[1]);
		if (!best || size < best.size) best = { code: candidate, size };
	}
	return best?.code ?? null;
}

/** Two records' counts added; a count either lacks is unknown for both. */
function addRecords(left: DataRecord, right: DataRecord): DataRecord {
	return Object.fromEntries(
		Object.entries(left).map(([key, value]) => {
			const other = right[key];
			if (value && other && typeof value === "object")
				return [
					key,
					addRecords(value as DataRecord, other as DataRecord),
				];
			if (typeof value === "string") return [key, value];
			const [a, b] = [num(value), num(other)];
			return [key, a === null || b === null ? null : a + b];
		}),
	);
}

const currentRecords = new WeakMap<Edition, Record<string, DataRecord>>();

/**
 * An edition's records of counts by current council: a recoded council's
 * under its new code, and those of councils since merged added together,
 * unless the file holds the merged council's own.
 */
export function currentCouncils(edition: Edition): Record<string, DataRecord> {
	let records = currentRecords.get(edition);
	if (records) return records;
	records = {};
	for (const [code, record] of Object.entries(edition.data)) {
		const current = successorCouncil(code) ?? code;
		if (current !== code && edition.data[current]) continue;
		const sofar = records[current];
		records[current] = sofar ? addRecords(sofar, record) : record;
	}
	currentRecords.set(edition, records);
	return records;
}

// Rolled-up neighbourhoods -------------------------------------------------

/**
 * Neighbourhoods rolled up into councils: the share of each council's
 * neighbourhoods in the most deprived tenth, nationally. It is the summary
 * the publishers give for councils themselves.
 */
const deprivationRecipe = (
	councilKey: string,
	decileOf: (record: DataRecord, count: number) => number | null,
	nameKey?: string,
): RankingRecipe => ({
	level: "localAuthority",
	rows: (context) => {
		const records = Object.values(context.edition.data);
		const councils = new Map<
			string,
			{ name: string; total: number; first: number; second: number }
		>();
		for (const record of records) {
			const code =
				String(record[councilKey] ?? "") ||
				(nameKey ? councilNamed(String(record[nameKey] ?? "")) : "");
			const decile = decileOf(record, records.length);
			if (!code || decile === null) continue;
			const council = councils.get(code) ?? {
				name: councilName(gazetteer.get(code)?.name ?? code),
				total: 0,
				first: 0,
				second: 0,
			};
			council.total += 1;
			if (decile <= 1) council.first += 1;
			if (decile <= 2) council.second += 1;
			councils.set(code, council);
		}
		return [...councils].map(([code, council]) => ({
			code,
			name: council.name,
			district: successorCouncil(code) ?? code,
			value: (council.first / council.total) * 100,
			record: { ...council },
		}));
	},
	columns: [
		column("In the most deprived 20%", "percent", (record) =>
			share(num(record.second), num(record.total)),
		),
		column("Neighbourhoods", "count", (record) => num(record.total)),
	],
});

/** Council names a source spells differently from the ONS. */
const COUNCIL_ALIASES: Readonly<Record<string, string>> = {
	// The Scottish Government's name for the Western Isles, used by SIMD.
	"Na h-Eileanan an Iar": "Na h-Eileanan Siar",
	// The 2025 local election results' spelling.
	"Stratford On Avon": "Stratford-on-Avon",
};

/**
 * A current council's code from its name, for rows that leave the code out.
 * A source may write "and" as "&", as in "Folkestone & Hythe".
 */
function councilNamed(name: string) {
	const spelt = (COUNCIL_ALIASES[name] ?? name).replace(/ & /g, " and ");
	const matches = gazetteer
		.resolveName(spelt, "localAuthority")
		.filter((entry) => successorCouncil(entry.code) === entry.code);
	return matches.length === 1 ? matches[0]!.code : "";
}

const decileField = (key: string) => (record: DataRecord) => num(record[key]);

/**
 * A 2021 neighbourhood's council: in England, from the newest deprivation
 * file, which lists every one; in Wales, from its name, as "Cardiff 001A".
 */
function neighbourhoodCouncil(
	context: RankingContext,
	code: string,
	name: unknown,
) {
	const imd = Object.entries(context.inputs.imd as Editions).sort(
		([a], [b]) => Number(b) - Number(a),
	)[0]?.[1];
	const listed = imd?.data[code]?.ladCode;
	if (typeof listed === "string") return successorCouncil(listed) ?? listed;
	return councilNamed(String(name ?? "").replace(/ \d+[A-Z]$/, ""));
}

/**
 * Census counts by neighbourhood added up into councils, ranked by the share
 * of the total that `part` counts. Columns are shares of the same total.
 */
const censusRecipe = (
	part: (counts: DataRecord) => number | null,
	columns: readonly RankingColumn[],
): RankingRecipe => ({
	level: "localAuthority",
	inputs: ["imd"],
	format: percentOne,
	rows: (context) => {
		const councils = new Map<string, Record<string, number>>();
		for (const [code, record] of Object.entries(context.edition.data)) {
			const council = neighbourhoodCouncil(context, code, record.name);
			const metrics = record.metrics as DataRecord | undefined;
			if (!council || !metrics) continue;
			const counts = councils.get(council) ?? {};
			for (const [key, value] of Object.entries(metrics))
				counts[key] = (counts[key] ?? 0) + (num(value) ?? 0);
			councils.set(council, counts);
		}
		return [...councils].flatMap(([code, counts]) => {
			const value = share(part(counts), num(counts.total));
			return value === null
				? []
				: [
						{
							code,
							name: councilName(
								gazetteer.get(code)?.name ?? code,
							),
							district: code,
							value,
							record: counts,
						},
					];
		});
	},
	columns,
});

/** A column of the share of a census total that some of its counts make up. */
const censusShare = (label: string, ...keys: string[]) =>
	column(label, "percent", (record) =>
		share(
			keys.reduce((sum, key) => sum + (num(record[key]) ?? 0), 0),
			num(record.total),
		),
	);

// Population -----------------------------------------------------------------

const ethnicShare = (
	label: string,
	count: (groups: ReturnType<typeof ethnicGroups>) => number,
) =>
	column(label, "percent", (record) => {
		const groups = ethnicGroups(record);
		return share(count(groups), groups.total);
	});

// Areas other than councils -----------------------------------------------

type Overlaps = {
	releases: Record<
		string,
		Record<string, { code: string; weight: number }[]>
	>;
};

/**
 * The council holding most of a constituency, from the newest boundary
 * release that has the code: a constituency is listed under that council's
 * places.
 */
function constituencyCouncil(context: RankingContext, code: string) {
	const { releases } = context.inputs[
		"constituency-lad-overlaps"
	] as Overlaps;
	for (const release of Object.keys(releases).sort().reverse()) {
		const overlaps = releases[release]![code];
		if (!overlaps?.length) continue;
		const main = overlaps.reduce((best, overlap) =>
			overlap.weight > best.weight ? overlap : best,
		);
		return successorCouncil(main.code) ?? main.code;
	}
	return null;
}

const constituencyRecipe = (
	value: (record: DataRecord) => number | null,
	columns: readonly RankingColumn[] = [],
): RankingRecipe => ({
	level: "constituency",
	inputs: ["constituency-lad-overlaps"],
	rows: (context) =>
		Object.entries(context.edition.data).flatMap(([code, record]) => {
			const ranked = value(record);
			const district = constituencyCouncil(context, code);
			if (ranked === null || !district) return [];
			return [
				{
					code,
					name: String(record.constituencyName ?? code),
					district,
					value: ranked,
					record,
				},
			];
		}),
	columns,
});

/** The parties as the election results abbreviate them. */
const PARTY_NAMES: Readonly<Record<string, string>> = {
	Lab: "Labour",
	Con: "Conservative",
	LD: "Liberal Democrat",
	SNP: "SNP",
	Green: "Green",
	RUK: "Reform UK",
	PC: "Plaid Cymru",
	SF: "Sinn Féin",
	DUP: "DUP",
	SDLP: "SDLP",
	APNI: "Alliance",
	UUP: "UUP",
	TUV: "TUV",
	Ind: "Independent",
	Spk: "Speaker",
};

/**
 * ITL1 regions are England's regions and the other three nations, so an ITL3
 * region, named for its ITL1 region by its code's third letter, covers that
 * region's councils.
 */
const ITL1_REGIONS: Readonly<Record<string, string>> = {
	C: "E12000001",
	D: "E12000002",
	E: "E12000003",
	F: "E12000004",
	G: "E12000005",
	H: "E12000006",
	I: "E12000007",
	J: "E12000008",
	K: "E12000009",
};
const ITL1_NATIONS: Readonly<Record<string, string>> = {
	L: "W",
	M: "S",
	N: "N",
};

function itlCouncils(code: string): string[] {
	const letter = code[2] ?? "";
	const region = ITL1_REGIONS[letter];
	const nation = ITL1_NATIONS[letter];
	return gazetteer
		.currentCouncilCodes()
		.filter((council) =>
			region
				? (gazetteer.get(council)?.parents ?? []).includes(region)
				: nation !== undefined && council.startsWith(nation),
		)
		.sort();
}

/** "NHS LANCASHIRE AND SOUTH CUMBRIA INTEGRATED CARE BOARD" reads "Lancashire and South Cumbria". */
export function boardName(name: string) {
	return name
		.replace(/^NHS\s+/i, "")
		.replace(/\s+INTEGRATED CARE BOARD$/i, "")
		.toLowerCase()
		.replace(
			/(^|[\s-])([a-z])/g,
			(_match, gap: string, letter: string) => gap + letter.toUpperCase(),
		)
		.replace(/\b(And|Of|The|Upon|On)\b/g, (word) => word.toLowerCase());
}

/** The parties as the local election results key them. */
const LOCAL_PARTY_NAMES: Readonly<Record<string, string>> = {
	LAB: "Labour",
	CON: "Conservative",
	LD: "Liberal Democrat",
	GREEN: "Green",
	REF: "Reform UK",
	RUK: "Reform UK",
	PC: "Plaid Cymru",
	IND: "Independent",
	BRX: "Brexit Party",
	UKIP: "UKIP",
	OTHER: "Other",
};

/** Years before a council's latest election whose wards fill its table. */
const LOCAL_ELECTION_CYCLE = 3;

/**
 * An area's result, ranked by its majority as a share of the votes cast;
 * null where it was uncontested, with no majority to rank.
 */
function electionRow(
	code: string,
	record: DataRecord,
	winnerKey: string | undefined,
	district: string,
	year: number,
): RankingRow | null {
	const votes = Object.entries(
		(record.partyVotes ?? {}) as Record<string, number>,
	)
		.filter(([, count]) => Number.isFinite(count) && count > 0)
		.sort((a, b) => b[1] - a[1]);
	if (votes.length < 2) return null;
	const total = votes.reduce((sum, [, count]) => sum + count, 0);
	const winner = winnerKey ?? votes[0]![0];
	const majority = votes[0]![1] - votes[1]![1];
	return {
		code,
		name: String(record.wardName ?? code),
		district,
		value: (majority / total) * 100,
		record: {
			winner: LOCAL_PARTY_NAMES[winner] ?? winner,
			majority,
			turnout: num(record.turnoutPercent) || null,
			year: String(year),
		},
	};
}

const editionResults = (edition: DatedEdition) =>
	(edition as DataRecord).results as Record<string, string> | undefined;

/**
 * Each council's wards from its latest election, highest majority first.
 * A council electing by thirds or halves may not contest every ward in a
 * year, so wards contested in the years just before fill the gaps, unless
 * the latest election was on new boundaries: new ward codes follow the old,
 * so an earlier code below all of the latest ones names a ward since gone.
 * County council divisions rank on their own, as another tier over the same
 * places.
 */
function localElectionRows(context: RankingContext): RankingRow[] {
	const wardToLad = context.inputs["ward-lad"] as Record<string, string>;
	const current = new Set(gazetteer.currentCouncilCodes());
	const councils = new Map<string, { year: number; lowest: string }>();
	const rows = new Map<string, RankingRow>();
	for (const edition of [...context.editions].reverse()) {
		const results = editionResults(edition);
		for (const [code, record] of Object.entries(edition.data)) {
			if (!/^[EW]05/.test(code) || rows.has(code)) continue;
			const ladCode = String(record.ladCode ?? "");
			const council = /^[EW]\d{8}$/.test(ladCode)
				? ladCode
				: wardToLad[code];
			// A council since merged away is the predecessor's, not today's.
			if (!council || !current.has(council)) continue;
			let latest = councils.get(council);
			if (!latest) {
				latest = { year: edition.year, lowest: code };
				councils.set(council, latest);
			}
			if (edition.year === latest.year) {
				if (code < latest.lowest) latest.lowest = code;
			} else if (
				edition.year < latest.year - LOCAL_ELECTION_CYCLE ||
				code < latest.lowest
			)
				continue;
			const row = electionRow(
				code,
				record,
				results?.[code],
				council,
				edition.year,
			);
			if (row) rows.set(code, row);
		}
	}
	return [...rows.values()];
}

/**
 * Each county council's divisions from its latest election, highest
 * majority first. A county elects every division at once, so its latest
 * election is the latest year holding most of its divisions; a by-election
 * is not one. The results give a division's district by code or by name; a
 * division with only its county, as in 2017, has no district to place it.
 */
function countyDivisionRows(context: RankingContext): RankingRow[] {
	const countyOf = localAuthorityCounty as Record<string, string>;
	const counties = new Map<string, Map<number, RankingRow[]>>();
	for (const edition of context.editions) {
		const results = editionResults(edition);
		for (const [code, record] of Object.entries(edition.data)) {
			if (!code.startsWith("E58")) continue;
			const ladCode = String(record.ladCode ?? "");
			const district = /^E0[6-9]\d{6}$/.test(ladCode)
				? ladCode
				: ladCode.startsWith("E10")
					? ""
					: councilNamed(String(record.ladName ?? ""));
			const county = countyOf[district];
			if (!county?.startsWith("E10")) continue;
			const row = electionRow(
				code,
				record,
				results?.[code],
				district,
				edition.year,
			);
			if (!row) continue;
			const years = counties.get(county) ?? new Map();
			years.set(edition.year, [...(years.get(edition.year) ?? []), row]);
			counties.set(county, years);
		}
	}
	return [...counties.values()].flatMap((years) => {
		const most = Math.max(
			...[...years.values()].map((rows) => rows.length),
		);
		const latest = Math.max(
			...[...years].flatMap(([year, rows]) =>
				rows.length * 2 > most ? [year] : [],
			),
		);
		return years.get(latest)!;
	});
}

// Recipes ------------------------------------------------------------------

const percentOne: DisplayFormat = { kind: "decimal", digits: 1, suffix: "%" };

const gigawattHours: DisplayFormat = {
	kind: "count",
	locale: "en-GB",
	round: true,
	suffix: " GWh",
};

const LOCAL_ELECTION_COLUMNS: readonly RankingColumn[] = [
	column("Winner", "text", (record) => String(record.winner)),
	column("Majority", "count", field("majority")),
	column("Turnout", "percent", field("turnout")),
	column("Election", "text", (record) => String(record.year)),
];

export const RANKING_RECIPES: Readonly<Record<string, RankingRecipe>> = {
	"adult-social-care-activity": {
		label: "Clients in long-term support",
		inputs: ["population-uk"],
		columns: [perThousand("Per 1,000 adults", 18)],
	},
	"air-quality": {
		format: { kind: "decimal", digits: 1, suffix: " µg/m³" },
		columns: [column("PM2.5", "micrograms", field("pm25Mean"))],
	},
	brexit: {
		value: field("pctLeave"),
		columns: [column("Turnout", "percent", field("pctTurnout"))],
	},
	"brexit-constituency": constituencyRecipe(field("pctLeave")),
	broadband: {
		format: percentOne,
		columns: [
			column("Superfast", "percent", field("pctSuperfast")),
			column("Gigabit", "percent", field("pctGigabit")),
		],
	},
	"business-activity": { columns: [per100k] },
	"car-availability": {
		columns: [
			breakdownShare("Two or more cars", "twoCars", "threeOrMoreCars"),
		],
	},
	"child-poverty": {
		columns: [
			changeSince("points"),
			column("Children", "count", field("childCount")),
		],
	},
	"claimant-count": {
		columns: [column("Claimants", "count", field("totalCount"))],
	},
	crime: {
		inputs: ["population-uk"],
		columns: [perThousandResidents],
	},
	burglary: {
		of: "crime",
		title: "Burglary Rate",
		label: "Burglaries per 1,000 residents",
		// Councils sit close together, so one decimal ties many.
		format: { kind: "decimal", digits: 2 },
		inputs: ["population-uk"],
		currentCouncils: true,
		value: rateOfResidents("burglary", 1000),
		columns: [
			column("Burglaries", "count", field("burglary")),
			column("Of homes", "count", field("residentialBurglary")),
			column(
				"Of businesses and other buildings",
				"count",
				field("nonResidentialBurglary"),
			),
		],
		note: "Rates divide recorded burglaries, of homes and of businesses, by the people who live in the area. Places with few residents but many workers and visitors, such as the City of London and Westminster, therefore rank high. Councils whose police force published no figure are left out.",
	},
	"electric-vehicle-chargers": { columns: [per100k] },
	"electricity-consumption": {
		format: gigawattHours,
		columns: [changeSince("percent")],
	},
	ethnicity: {
		value: (record) => {
			const groups = ethnicGroups(record);
			return share(groups.whiteBritish, groups.total);
		},
		columns: [
			ethnicShare("Asian", (groups) => groups.asian),
			ethnicShare("Black", (groups) => groups.black),
			ethnicShare("Mixed", (groups) => groups.mixed),
			ethnicShare(
				"Other White",
				(groups) => groups.white - groups.whiteBritish,
			),
			ethnicShare("Other", (groups) => groups.other),
		],
	},
	"fuel-poverty": {
		level: "localAuthority",
		inputs: ["imd"],
		rows: (context) => {
			const imd = Object.values(context.inputs.imd as Editions)[0]!;
			const councils = new Map<
				string,
				{ households: number; fuelPoor: number }
			>();
			for (const [lsoa, record] of Object.entries(context.edition.data)) {
				const code = imd.data[lsoa]?.ladCode;
				const households = num(record.householdCount);
				const fuelPoor = num(record.fuelPoorHouseholdCount);
				if (
					typeof code !== "string" ||
					!households ||
					fuelPoor === null
				)
					continue;
				const council = councils.get(code) ?? {
					households: 0,
					fuelPoor: 0,
				};
				council.households += households;
				council.fuelPoor += fuelPoor;
				councils.set(code, council);
			}
			return [...councils].map(([code, council]) => ({
				code,
				name: councilName(gazetteer.get(code)?.name ?? code),
				district: successorCouncil(code) ?? code,
				value: (council.fuelPoor / council.households) * 100,
				record: council,
			}));
		},
		columns: [column("Fuel-poor households", "count", field("fuelPoor"))],
	},
	"gas-consumption": {
		format: gigawattHours,
		columns: [changeSince("percent")],
	},
	"general-election": {
		...constituencyRecipe(
			(record) => share(num(record.majority), num(record.validVotes)),
			[
				column("Winner", "text", (record) => {
					const party = String(record.firstParty ?? "");
					return party ? (PARTY_NAMES[party] ?? party) : null;
				}),
				column("Majority", "count", field("majority")),
				column("Turnout", "percent", field("turnoutPercent")),
			],
		),
		earlierPeriods: true,
	},
	"ghg-emissions": {
		columns: [changeSince("percent"), changeSince("percent", "first")],
	},
	"general-health": {
		...censusRecipe(field("goodHealth"), [
			censusShare("Bad or very bad health", "bad", "veryBad"),
			column("Residents", "count", field("total")),
		]),
		label: "In good or very good health",
	},
	"healthy-life-expectancy": {
		columns: [
			column("Male", "years", field("maleBirthLE")),
			column("Female", "years", field("femaleBirthLE")),
		],
	},
	homelessness: {
		columns: [
			column(
				"Households",
				"count",
				field("householdsInTemporaryAccommodation"),
			),
			column(
				"Children",
				"count",
				field("childrenInTemporaryAccommodation"),
			),
		],
	},
	"house-price": {
		columns: [
			changeOnYearBefore("percent", (record, year) =>
				field("prices", String(year))(record),
			),
		],
	},
	imd: deprivationRecipe("ladCode", decileField("imdDecile")),
	income: { columns: [payChange] },
	jobs: {
		// Published to the nearest thousand: "1,000", not "1k" like its legend.
		format: { kind: "count", locale: "en-GB", round: true },
		columns: [
			column("Per 100 residents", "count", (record) => {
				const per100kPeople = field(
					"metrics",
					"per100kPopulation",
				)(record);
				return per100kPeople === null ? null : per100kPeople / 1000;
			}),
			changeSince("percent"),
		],
	},
	"housing-tenure": {
		...censusRecipe(field("owned"), [
			censusShare("Social rent", "social"),
			censusShare("Private rent", "private"),
			column("Households", "count", field("total")),
		]),
		label: "Homes owned",
	},
	"housing-affordability": {
		label: "House prices to earnings",
		format: { kind: "decimal", digits: 2, suffix: "×" },
	},
	"life-expectancy": {
		label: "Life expectancy at birth",
		format: { kind: "decimal", digits: 1, suffix: " years" },
		columns: [
			column("Male", "years", field("maleBirthLE")),
			column("Female", "years", field("femaleBirthLE")),
		],
	},
	"county-election": {
		of: "local-election",
		level: "division",
		title: "Latest County Council Election Results",
		label: "Majority as a share of votes",
		format: percentOne,
		rows: countyDivisionRows,
		columns: LOCAL_ELECTION_COLUMNS,
	},
	"local-election": {
		level: "ward",
		inputs: ["ward-lad"],
		title: "Latest Local Election Results",
		label: "Majority as a share of votes",
		format: percentOne,
		rows: localElectionRows,
		columns: LOCAL_ELECTION_COLUMNS,
	},
	"nhs-waiting": {
		level: "icb",
		rows: (context) => {
			const ladToIcb = (context.edition as DataRecord).ladToIcb as Record<
				string,
				string
			>;
			const councils = new Map<string, string[]>();
			for (const [council, board] of Object.entries(ladToIcb ?? {})) {
				const list = councils.get(board) ?? [];
				list.push(successorCouncil(council) ?? council);
				councils.set(board, list);
			}
			return Object.entries(context.edition.data).flatMap(
				([code, record]) => {
					const value = num(record.pctOver18Weeks);
					const within = [
						...new Set(councils.get(code) ?? []),
					].sort();
					if (value === null || within.length === 0) return [];
					return [
						{
							code,
							name: boardName(String(record.icbName ?? code)),
							district: within[0]!,
							within,
							value,
							record,
						},
					];
				},
			);
		},
		columns: [
			column("Waiting", "count", field("total")),
			column("Over 18 weeks", "count", field("over18Weeks")),
		],
	},
	"mobile-coverage": {
		format: percentOne,
		columns: [
			column(
				"4G indoors, all operators",
				"percent",
				field("pct4GIndoorAll"),
			),
		],
	},
	"net-additional-dwellings": {
		inputs: ["population-uk"],
		columns: [perThousandResidents],
	},
	nimdm: deprivationRecipe("lgdCode", (record, count) => {
		const rank = num(record.nimdmRank);
		return rank === null ? null : Math.ceil((rank / count) * 10);
	}),
	population: {
		dataset: "population-uk",
		title: "Population",
		label: "Number of residents",
		format: { kind: "count" },
		currentCouncils: true,
		value: allResidents,
		columns: [changeSince("percent"), changeSince("percent", "first")],
	},
	"population-growth": {
		dataset: "population-uk",
		title: "Population Growth",
		label: "Population growth in ten years",
		format: { kind: "decimal", digits: 1, suffix: "%" },
		inputs: ["population-uk"],
		currentCouncils: true,
		value: (record, code, { year }, inputs) =>
			year
				? change(
						"percent",
						allResidents(record),
						residents({ inputs, year: year - 10 }, code),
					)
				: null,
		columns: [
			column("Residents", "count", allResidents),
			{
				label: "Residents added",
				format: "count",
				value: (row, context) => {
					const now = allResidents(row.record);
					const before = residents(
						{ inputs: context.inputs, year: context.year - 10 },
						row.code,
					);
					return now === null || before === null
						? null
						: now - before;
				},
			},
		],
	},
	"overweight-adults": {
		of: "public-health",
		title: "Overweight Adults",
		label: "Adults overweight or obese",
		format: percentOne,
		value: field("metrics", "adultExcessWeight"),
		columns: [
			column(
				"Overweight in reception",
				"percent",
				field("metrics", "receptionExcessWeight"),
			),
			column(
				"Overweight in year 6",
				"percent",
				field("metrics", "year6ExcessWeight"),
			),
			column(
				"Physically active adults",
				"percent",
				field("metrics", "activity"),
			),
		],
	},
	"road-collisions": {
		dataset: "road-collisions",
		title: "Road Collision Rate",
		label: "Collisions per 100,000 residents",
		format: { kind: "count", digits: 1 },
		inputs: ["population-uk"],
		currentCouncils: true,
		value: rateOfResidents("collisions", 100_000),
		columns: [
			column("Collisions", "count", field("collisions")),
			column("Fatal", "count", field("fatal")),
			column("Serious", "count", field("serious")),
			{
				label: (context) =>
					context.previous
						? `Collisions, change since ${context.previous.year}`
						: null,
				format: "signedPercent",
				value: (row, context) =>
					change(
						"percent",
						num(row.record.collisions),
						num(context.previous?.data[row.code]?.collisions),
					),
			},
		],
		note: "Rates divide the collisions on an area's roads by the people who live there, not by its traffic. Places with few residents but many workers and visitors, such as the City of London and Westminster, or with busy through roads, therefore rank high.",
	},
	"public-health": {
		label: "Adults who smoke",
		format: percentOne,
		columns: [
			column(
				"Adults overweight",
				"percent",
				field("metrics", "adultExcessWeight"),
			),
			column(
				"Physically active adults",
				"percent",
				field("metrics", "activity"),
			),
			column(
				"Preventable deaths per 100,000",
				"count",
				field("metrics", "preventableMortality"),
			),
		],
	},
	"pupil-absence": {
		label: "Sessions missed",
		// Councils' rates sit within a few points, so one decimal ties many.
		format: { kind: "decimal", digits: 2, suffix: "%" },
		columns: [
			column("Persistently absent", "percent", (record) =>
				share(
					field("metrics", "persistent")(record),
					field("metrics", "enrolments")(record),
				),
			),
			column("Unauthorised absence", "percent", (record) =>
				share(
					field("metrics", "unauthorised")(record),
					field("metrics", "sessions")(record),
				),
			),
		],
	},
	"planning-applications": {
		label: "Applications received",
		inputs: ["population-uk"],
		columns: [
			column("Decided", "count", field("metrics", "decided")),
			perThousandResidents,
		],
	},
	"population-age": {
		level: "ward",
		value: (record) => medianAge(record.total),
		columns: [
			column("Under 18", "percent", (record) =>
				ageShare(record.total, 0, 17),
			),
			column("65 and over", "percent", (record) =>
				ageShare(record.total, 65),
			),
		],
	},
	"population-density": {
		level: "ward",
		inputs: ["ward-areas"],
		rows: (context) => {
			const areas = context.inputs["ward-areas"] as Record<
				string,
				number
			>;
			return Object.entries(context.edition.data).flatMap(
				([code, record]) => {
					const area = areas[code];
					const people = sumValues(record.total);
					if (!area || !people || typeof record.wardName !== "string")
						return [];
					return [
						{
							code,
							name: record.wardName,
							district: String(record.ladCode ?? ""),
							value: people / area,
							record: { people, area },
						},
					];
				},
			);
		},
		columns: [
			column("Residents", "count", field("people")),
			column("Area", "squareKm", field("area")),
		],
	},
	// The map colours the gap between men and women; a table reads plainer
	// as women's share.
	"population-gender": {
		level: "ward",
		label: "Women's share",
		format: percentOne,
		value: (record) => {
			const women = sumValues(record.females);
			return share(women, women + sumValues(record.males));
		},
		columns: [
			column("Women", "count", (record) => sumValues(record.females)),
			column("Men", "count", (record) => sumValues(record.males)),
		],
	},
	qualification: {
		columns: [breakdownShare("No qualifications", "noQualifications")],
	},
	"regional-gdp": {
		level: "itl3",
		rows: (context) =>
			Object.entries(context.edition.data).flatMap(([code, record]) => {
				const value = num(record.gdpMillionGbp);
				const within = itlCouncils(code);
				if (value === null || within.length === 0) return [];
				return [
					{
						code,
						name: String(record.itlName ?? code),
						district: within[0]!,
						within,
						value,
						record,
					},
				];
			}),
		columns: [
			{
				label: (context) =>
					context.previous
						? `Change since ${context.previous.year}`
						: null,
				format: "signedPercent",
				value: (row, context) =>
					change(
						"percent",
						row.value,
						num(context.previous?.data[row.code]?.gdpMillionGbp),
					),
			},
		],
	},

	"school-performance": {
		label: "English and maths at grade 4 or above",
		format: percentOne,
		columns: [
			changeOnYearBefore("points", (record, year) =>
				field("series", String(year), "ptL2basics94")(record),
			),
			column("Grade 5 or above", "percent", field("ptL2basics95")),
		],
	},
	"school-performance-disadvantage": {
		format: { kind: "decimal", digits: 1, suffix: " pts behind" },
		columns: [
			changeOnYearBefore("points", (record, year) =>
				field("series", String(year), "att8Gap")(record),
			),
		],
	},
	simd: deprivationRecipe(
		"councilAreaCode",
		decileField("simdDecile"),
		"councilAreaName",
	),
	"travel-to-work": {
		label: "Travel to work by car or van",
		columns: [
			breakdownShare("Work from home", "workFromHome"),
			breakdownShare("Public transport", "publicTransport"),
			breakdownShare("Walk or cycle", "onFoot", "bicycle"),
		],
	},
	unemployment: {
		columns: [
			changeOnYearBefore("points", (record, year) =>
				field("rates", String(year))(record),
			),
		],
	},
	waste: {
		columns: [
			column("Recycled", "percent", (record) =>
				share(
					field("metrics", "recycledTonnes")(record),
					num(record.value),
				),
			),
		],
	},
	wimd: deprivationRecipe("ladCode", decileField("wimdDecile")),
	"workplace-income": {
		label: "Median annual pay of jobs based here",
		format: { kind: "count", locale: "en-GB", prefix: "£", round: true },
		columns: [payChange],
	},
};
