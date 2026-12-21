import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATASET_SPLIT_MODULES } from "@uk-data-atlas/datasets/registry";
import { readPlacement } from "../crosswalk-weights/placements.ts";
import {
	readStoredAtoms,
	weightAtomsDirectory,
} from "../crosswalk-weights/storedAtoms.ts";
import { crosswalkWeightsDirectory } from "../crosswalk-weights/paths.ts";
import type { Placement } from "../crosswalk-weights/weigh.ts";

/**
 * What the notional estimate reads: the weight atoms and where they lie, the
 * 2010 to 2024 general elections by seat, ward local election results, and
 * census 2021 counts by LSOA. All of it is read from a built checkout, read only, before
 * `assemble-atlas`: the published series are in `atlas-base.sqlite`.
 */

export type Votes = Record<string, number>;

export type LocalSource = {
	/** Polling day. */
	period: string;
	/** The ward boundary release the results are published on. */
	release: string;
	wards: Map<string, Votes>;
	keys: string[];
	/**
	 * The share-alike licence (`MODULE_LICENCES` id) the results are under, so
	 * that anything built from them must be under too. Absent when none is.
	 */
	shareAlike?: string;
};

export type NotionalInputs = {
	population: Float64Array;
	atoms: number;
	oldSeats: Placement;
	newSeats: Placement;
	lsoa: Placement;
	wards: Map<string, Placement>;
	general: Map<string, Votes>;
	generalKeys: string[];
	local: LocalSource[];
	/** Census 2021 counts by LSOA, per dataset and category. */
	census: Map<string, Map<string, Record<string, number>>>;
	censusKeys: string[];
	names: Map<string, string>;
};

export const OLD_SEATS = "2019-12-uk-bgc";
export const NEW_SEATS = "2024-07-uk-bgc";
export const LSOA = "2021-12-ew-bgc-v5";
/**
 * The general elections fought on the same seats as 2019, estimated with the
 * 2019 seats' placement. Their results are published on this release, whose
 * codes are the 2019 release's.
 */
export const EARLIER_DAYS = ["2010-05-06", "2015-05-07", "2017-06-08"] as const;
export const EARLIER_SEATS = "2017-12-uk-bgc";
export const GENERAL_DAY = "2019-12-12";
export const LATER_DAY = "2024-07-04";
/** The constituency release a general election's results are published on. */
export const seatsOf = (period: string) =>
	period === LATER_DAY
		? NEW_SEATS
		: period === GENERAL_DAY
			? OLD_SEATS
			: EARLIER_SEATS;
/** Local elections after this are too far from 2019 to stand in for it. */
export const LOCAL_LAST = "2023-12-31";
export const CENSUS_DATASETS = [
	"ts007a",
	"ts021",
	"ts037",
	"ts054",
	"ts066",
] as const;

/**
 * The share-alike licence local results polled on this day are under, if any,
 * by the date ranges of the licensed-rows modules that take local elections.
 */
export const shareAlikeLocal = (period: string) =>
	DATASET_SPLIT_MODULES.find(
		(split) =>
			split.holds === "licensed-rows" &&
			(split.datasets as readonly string[]).includes("local-election") &&
			split.electionDates !== undefined &&
			period >= split.electionDates.from &&
			period <= split.electionDates.to,
	)?.licence;

type ValueRow = { key: string; code: string; period: string; value: number };

// Select matching series first, then read observations by their primary key.
// Keep the observation order for callers that accumulate rows.
export const values = (
	database: DatabaseSync,
	keyLike: string,
	periodLike = "%",
) =>
	database
		.prepare(
			`SELECT s.key AS key, a.code AS code, p.label AS period, o.value AS value
			FROM series s CROSS JOIN observation o ON s.id = o.series_id
			JOIN area_version v ON v.id = o.area_version_id JOIN area a ON a.id = v.area_id
			JOIN period p ON p.id = o.period_id
			WHERE s.method = 'published' AND s.key LIKE ? AND p.label LIKE ? AND o.value IS NOT NULL
				ORDER BY s.id, o.area_version_id, o.period_id`,
		)
		.iterate(keyLike, periodLike) as Iterable<ValueRow>;

export const party = (key: string) => key.slice(key.lastIndexOf("=") + 1);

export const group = <T>(map: Map<string, T>, key: string, make: () => T) => {
	let found = map.get(key);
	if (found === undefined) map.set(key, (found = make()));
	return found;
};

export type GeneralResult = {
	general: Map<string, Votes>;
	generalKeys: string[];
};

const generalResult = (
	database: DatabaseSync,
	release: string,
	day: string,
): GeneralResult => {
	const general = new Map<string, Votes>();
	const keys = new Set<string>();
	for (const row of values(
		database,
		`general-election/party-votes/constituency:${release}/%`,
		day,
	)) {
		group<Votes>(general, row.code, () => ({}))[party(row.key)] = row.value;
		keys.add(row.key);
	}
	return { general, generalKeys: [...keys].sort() };
};

const inGreatBritain = (code: string) => /^[EWS]/.test(code);

/**
 * The estimate covers Great Britain: its local results and wards are GB only,
 * so atoms in Northern Ireland seats carry no population here.
 */
const greatBritainOnly = (population: Float64Array, ...seats: Placement[]) => {
	const kept = Float64Array.from(population);
	for (let i = 0; i < kept.length; i++)
		for (const placement of seats) {
			const at = placement.area[i]!;
			if (at >= 0 && !inGreatBritain(placement.codes[at]!)) kept[i] = 0;
		}
	return kept;
};

export const readNotionalInputs = (root: string) => {
	const directories = [
		join(weightAtomsDirectory(root), "placements"),
		join(crosswalkWeightsDirectory(root), "placements"),
	];
	const place = (geography: string, release: string) => {
		const found = readPlacement(directories, geography, release);
		if (!found)
			throw new Error(
				`No placement of the atoms in ${geography} ${release}`,
			);
		return found;
	};
	const atoms = readStoredAtoms(root);
	const database = new DatabaseSync(
		join(root, "data/build/atlas-base.sqlite"),
		{
			readOnly: true,
		},
	);
	try {
		const earlier = generalResult(database, OLD_SEATS, GENERAL_DAY);
		const later = generalResult(database, NEW_SEATS, LATER_DAY);
		const earlierGenerals = new Map(
			EARLIER_DAYS.map((day) => [
				day,
				generalResult(database, EARLIER_SEATS, day),
			]),
		);
		const sources = new Map<string, LocalSource>();
		for (const row of values(
			database,
			"local-election/party-votes/ward:%",
		)) {
			if (row.period > LOCAL_LAST) continue;
			const release = row.key.split("/")[2]!.slice("ward:".length);
			const source = group(sources, `${row.period}|${release}`, () => ({
				period: row.period,
				release,
				wards: new Map(),
				keys: [],
				shareAlike: shareAlikeLocal(row.period),
			}));
			group<Votes>(source.wards, row.code, () => ({}))[party(row.key)] =
				row.value;
			if (!source.keys.includes(row.key)) source.keys.push(row.key);
		}
		const census = new Map<string, Map<string, Record<string, number>>>();
		const censusKeys = new Set<string>();
		for (const dataset of CENSUS_DATASETS) {
			const byArea = new Map<string, Record<string, number>>();
			for (const row of values(
				database,
				`census-2021-${dataset}/%/lsoa:${LSOA}/%`,
			)) {
				group<Record<string, number>>(byArea, row.code, () => ({}))[
					party(row.key)
				] = row.value;
				censusKeys.add(row.key);
			}
			census.set(dataset, byArea);
		}
		const names = new Map(
			(
				database
					.prepare(
						`SELECT a.code AS code, v.name AS name FROM area_version v
						JOIN area a ON a.id = v.area_id JOIN area_release r ON r.id = v.release_id
						WHERE r.geography = 'constituency' AND r.release IN (?, ?)`,
					)
					.all(OLD_SEATS, NEW_SEATS) as {
					code: string;
					name: string;
				}[]
			).map((row) => [row.code, row.name]),
		);
		const local = [...sources.values()];
		const oldSeats = place("constituency", OLD_SEATS);
		const newSeats = place("constituency", NEW_SEATS);
		return {
			population: greatBritainOnly(
				atoms.measures.population,
				oldSeats,
				newSeats,
			),
			atoms: atoms.count,
			oldSeats,
			newSeats,
			lsoa: place("lsoa", LSOA),
			wards: new Map(
				[...new Set(local.map((s) => s.release))].map((release) => [
					release,
					place("ward", release),
				]),
			),
			...earlier,
			earlierGenerals,
			later,
			local,
			census,
			censusKeys: [...censusKeys].sort(),
			names,
		};
	} finally {
		database.close();
	}
};
