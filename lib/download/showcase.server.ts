import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import proj4 from "proj4";
import { FILTERS, FILTER_IDS, type FinderCouncil } from "@/lib/download/finder";
import type { ElectionShares, PlaceProfile } from "@/lib/download/showcase";
import { SUBJECTS, SUBJECT_IDS, type Council } from "@/lib/download/subjects";
import { ZOOM_LEVELS } from "@/lib/download/zoomShapes";

const ATLAS = join(
	/* turbopackIgnore: true */ process.cwd(),
	"data/build/atlas.sqlite",
);

const COUNCILS = "geography = 'localAuthority' AND release = '2026-05-uk-bgc'";

/** WGS 84 to the British National Grid the outlines are drawn on. */
const toGrid = proj4(
	"+proj=longlat +datum=WGS84 +no_defs",
	"+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 " +
		"+ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 " +
		"+units=m +no_defs",
);

interface CouncilPlace {
	code: string;
	name: string;
	/** Metres east and north on the British National Grid. */
	at: [number, number];
}

const readCouncilPlaces = (db: DatabaseSync): CouncilPlace[] => {
	const rows = db
		.prepare(
			`SELECT a.code, a.name, l.longitude, l.latitude
			 FROM v_area_version a
			 JOIN v_area_location l USING (area_version_id)
			 WHERE ${COUNCILS} AND a.code LIKE 'E%' ORDER BY a.name`,
		)
		.all() as {
		code: string;
		name: string;
		longitude: number;
		latitude: number;
	}[];
	return rows.map(({ code, name, longitude, latitude }) => ({
		code,
		name,
		at: toGrid.forward([longitude, latitude]) as [number, number],
	}));
};

const byArea = (rows: unknown) =>
	new Map(
		(rows as { area_code: string; value: number | null }[]).map((row) => [
			row.area_code,
			row.value,
		]),
	);

const readFinder = (
	db: DatabaseSync,
	areas: readonly CouncilPlace[],
): FinderCouncil[] => {
	const { centre, metres } = ZOOM_LEVELS[0];
	const figures = FILTER_IDS.map((id) => {
		const { measure, members, period } = FILTERS[id];
		return byArea(
			db
				.prepare(
					`SELECT area_code, value FROM v_observation_default
					 WHERE ${COUNCILS} AND measure = ? AND period = ?
					   ${members ? "AND members = ?" : ""}`,
				)
				.all(measure, period, ...(members ? [members] : [])),
		);
	});
	return areas.map(({ code, name, at: [easting, northing] }) => ({
		code,
		name,
		x: Math.round(((easting - centre[0]) * 1000) / metres),
		y: Math.round(((centre[1] - northing) * 1000) / metres),
		values: figures.map((byCode) => {
			const value = byCode.get(code) ?? null;
			return value === null ? null : Number(value.toFixed(2));
		}),
	}));
};

/** Every council in England with its figure for each subject compared. */
const readSubjects = (
	db: DatabaseSync,
	areas: readonly CouncilPlace[],
): Council[] => {
	const figures = SUBJECT_IDS.map((id) =>
		byArea(db.prepare(SUBJECTS[id].sql).all()),
	);
	const people = byArea(
		db
			.prepare(
				`SELECT area_code, value FROM v_observation_default
				 WHERE ${COUNCILS} AND measure = 'population'
				   AND members = 'sex=all' AND period = '2024'`,
			)
			.all(),
	);
	return areas.map(({ code, name, at }) => ({
		code,
		// "Bristol, City of" reads better in a sentence as "Bristol".
		name: name.split(", ")[0],
		population: people.get(code) ?? 0,
		at: [Math.round(at[0] / 1000), Math.round(at[1] / 1000)],
		values: figures.map((byCode) => {
			const value = byCode.get(code) ?? null;
			return value === null ? null : Number(value.toFixed(3));
		}),
	}));
};

/** Councils unlike each other, that every tile has a figure for. */
const PLACES: readonly (readonly [string, string])[] = [
	["E08000003", "Manchester"],
	["E07000079", "Cotswold"],
	["E09000007", "Camden"],
	["E06000009", "Blackpool"],
	["E06000023", "Bristol"],
	["E07000148", "Norwich"],
];

/** For measures whose newest periods come from a second dataset. */
const ANY = "%";

const readPlace = (
	db: DatabaseSync,
	code: string,
	name: string,
): PlaceProfile => {
	const from = (view: string) =>
		db.prepare(
			`SELECT period, value FROM ${view}
			 WHERE ${COUNCILS} AND area_code = ? AND dataset LIKE ? AND measure = ?
			   AND coalesce(members, '') = ? ORDER BY period`,
		);
	// The default view holds one series a measure, but not every census answer.
	const preferred = from("v_observation_default");
	const every = from("v_observation");
	const series = (dataset: string, measure: string, members = "") => {
		const census =
			dataset === "housing-tenure" || dataset === "travel-to-work";
		const rows = (census ? every : preferred).all(
			code,
			dataset,
			measure,
			members,
		) as {
			period: string;
			value: number;
		}[];
		if (rows.length === 0)
			throw new Error(`No ${measure} (${members}) for ${name}`);
		return rows.map(
			({ period, value }) =>
				[period, Number(value.toFixed(2))] as [string, number],
		);
	};
	const latest = (dataset: string, measure: string, members = "") =>
		series(dataset, measure, members).at(-1)![1];
	const homes = (tenure: string) =>
		latest("housing-tenure", "households", `tenure=${tenure}`);
	const work = (method: string) =>
		latest(
			"travel-to-work",
			"people-in-employment",
			`travel-method=${method}`,
		);
	// Kilotonnes over thousands of people, so tonnes a person.
	const people = new Map(series("ghg-emissions", "ghg-population"));
	return {
		code,
		name,
		population: series("population-lsoa", "population", "sex=all"),
		housePrice: series("house-price", "house-price-mean"),
		claimants: series(ANY, "claimant-rate"),
		fullFibre: latest(
			"broadband",
			"broadband-availability",
			"broadband-speed=full-fibre",
		),
		emissions: series(
			"ghg-emissions",
			"ghg-emissions",
			"emissions-sector=total",
		).map(([year, kilotonnes]) => [
			year,
			Number((kilotonnes / people.get(year)!).toFixed(1)),
		]),
		tenure: {
			total: homes("total"),
			owned: homes("owned"),
			shared: homes("shared-ownership"),
			social: homes("social-rented"),
			private: homes("private-rented") + homes("rent-free"),
		},
		work: {
			total: work("total"),
			home: work("home"),
			car: work("car") + work("taxi") + work("motorcycle"),
			transit: work("public-transport"),
			active: work("on-foot") + work("bicycle"),
		},
		life: {
			women: series(ANY, "life-expectancy", "sex=female"),
			men: series(ANY, "life-expectancy", "sex=male"),
		},
		remain: latest(
			"brexit",
			"referendum-votes",
			"referendum-answer=remain",
		),
		leave: latest("brexit", "referendum-votes", "referendum-answer=leave"),
		gcse: latest("school-performance", "gcse-english-maths-grade-4"),
		chargers: latest("electric-vehicle-chargers", "public-ev-chargers"),
	};
};

/** 2024 parties in the five groups the older results are published in. */
const GROUP_2024: Readonly<Record<string, keyof ElectionShares["votes"]>> = {
	"party=con": "con",
	"party=lab": "lab",
	"party=ld": "lib",
	"party=snp": "nat",
	"party=pc": "nat",
};

const readElections = (db: DatabaseSync): ElectionShares[] => {
	const rows = db
		.prepare(
			`SELECT period, members, sum(value) AS votes FROM v_observation
			 WHERE measure = 'party-votes' AND (
			   (dataset = 'historical-general-election' AND (
			     geography = 'historicalConstituency' OR (
			       geography = 'constituency'
			       AND release IN ('2017-12-uk-bgc', '2019-12-uk-bgc'))))
			   OR (dataset = 'general-election' AND period = '2024-07-04'
			     AND geography = 'constituency'
			     AND release = '2024-07-uk-bgc'))
			 GROUP BY period, members ORDER BY period`,
		)
		.all() as { period: string; members: string; votes: number }[];
	const elections = new Map<string, ElectionShares>();
	for (const { period, members, votes } of rows) {
		const election = elections.get(period) ?? {
			date: period,
			votes: { con: 0, lab: 0, lib: 0, nat: 0, other: 0 },
		};
		const group = members.startsWith("party-group=")
			? (members.slice(
					"party-group=".length,
				) as keyof typeof election.votes)
			: (GROUP_2024[members] ?? "other");
		election.votes[group] += votes;
		elections.set(period, election);
	}
	return [...elections.values()];
};

export interface Showcase {
	/** The councils as the finder draws and filters them. */
	finder: FinderCouncil[];
	/** The councils with the subjects they are compared on. */
	councils: Council[];
	places: PlaceProfile[];
	elections: ElectionShares[];
}

/** The figures the page's worked examples draw, or null with no build. */
export const readShowcase = (): Showcase | null => {
	if (!existsSync(ATLAS)) return null;
	const db = new DatabaseSync(ATLAS, { readOnly: true });
	try {
		const areas = readCouncilPlaces(db);
		return {
			finder: readFinder(db, areas),
			councils: readSubjects(db, areas),
			places: PLACES.map(([code, name]) => readPlace(db, code, name)),
			elections: readElections(db),
		};
	} finally {
		db.close();
	}
};
