import type { DatabaseSync } from "node:sqlite";
import type { IdRegistries } from "../ids/idRegistries.ts";
import { EARLIER_DAYS, NEW_SEATS, seatsOf } from "./inputs.ts";
import { HIERARCHY_LINKS_SQL } from "../storage/areaHierarchy.ts";

/**
 * General election votes by party on the latest wards, from the ward
 * estimates, and summed onto the areas those wards nest in: local
 * authorities, and through them counties and unitary authorities,
 * ceremonial counties and ITL regions. Constituencies cross these areas, so a regrouping of seat results
 * reaches few of them; the ward estimates split each seat's votes, so their
 * sums reach every area in Great Britain. An area is filled only when every
 * ward in it has an estimate, and an ITL3 region only when every authority
 * in it lies wholly inside it.
 */

const WARDS = "2026-05-uk-bgc";
/** The authorities the wards nest in, which share their codes with the release below. */
const AUTHORITIES = "2026-05-uk-bgc";
const LOOKUP_AUTHORITIES = "2025-12-uk-bgc";

/** Each area set the votes are summed onto, as the atlas's boundary scale names it. */
const TARGETS = [
	{ geography: "localAuthority", release: AUTHORITIES },
	{ geography: "countyAndUnitaryAuthority", release: "2025-12-uk-bgc" },
	{ geography: "ceremonialCounty", release: "2025-12-ew-bgc" },
	{ geography: "itl3", release: "2025-01-uk-bgc-v2" },
	{ geography: "itl2", release: "2025-01-uk-bgc" },
	{ geography: "itl1", release: "2025-01-uk-bgc" },
] as const;

type Estimate = { ward: string; party: string; votes: number; risk: number };
type Sum = { votes: number; risk: number };

export const copyWardVotes = (database: DatabaseSync, ids: IdRegistries) => {
	const stale = (what: string) =>
		new Error(
			`The general election ward votes need ${what}: rebuild notional-elections`,
		);
	const releaseId = (geography: string, release: string) => {
		const row = database
			.prepare(
				"SELECT id FROM area_release WHERE geography = ? AND release = ?",
			)
			.get(geography, release);
		if (!row) throw stale(`the ${geography} release ${release}`);
		return Number(row.id);
	};
	const versions = (geography: string, release: string) =>
		new Map(
			(
				database
					.prepare(
						`SELECT a.code, v.id FROM area_version v JOIN area a ON a.id = v.area_id
						WHERE v.release_id = ?`,
					)
					.all(releaseId(geography, release)) as {
					code: string;
					id: number;
				}[]
			).map((row) => [row.code, Number(row.id)]),
		);
	/** Each child code's parent codes, from the area hierarchy between two releases. */
	const parents = (
		child: [geography: string, release: string],
		parent: [geography: string, release: string],
		exactOnly: boolean,
	) => {
		const rows = database
			.prepare(
				`SELECT c.code AS child, p.code AS parent
				FROM (${HIERARCHY_LINKS_SQL}) h
				JOIN area_version cv ON cv.id = h.child_version_id
				JOIN area c ON c.id = cv.area_id
				JOIN area_version pv ON pv.id = h.parent_version_id
				JOIN area p ON p.id = pv.area_id
				WHERE cv.release_id = ? AND pv.release_id = ?
					AND (? = 0 OR h.accuracy = 'exact')`,
			)
			.all(
				releaseId(...child),
				releaseId(...parent),
				exactOnly ? 1 : 0,
			) as { child: string; parent: string }[];
		const of = new Map<string, string[]>();
		for (const { child: code, parent: up } of rows)
			of.set(code, [...(of.get(code) ?? []), up]);
		return of;
	};

	const wardVersions = versions("ward", WARDS);
	const seatRelease = releaseId("constituency", NEW_SEATS);
	const seatVersions = versions("constituency", NEW_SEATS);
	const authorityOf = parents(
		["ward", WARDS],
		["localAuthority", AUTHORITIES],
		true,
	);
	for (const ward of wardVersions.keys())
		if (authorityOf.get(ward)?.length !== 1)
			throw stale(`ward ${ward} nested in one authority`);
	/** Each authority's parents on a target. ITL2 and ITL1 are reached through ITL3. */
	const upOfTarget = (
		target: (typeof TARGETS)[number],
	): Map<string, string[]> | undefined => {
		if (target.geography === "localAuthority") return undefined;
		if (target.geography === "itl2" || target.geography === "itl1") {
			const below = TARGETS[TARGETS.findIndex((t) => t === target) - 1]!;
			const lower = upOfTarget(below)!;
			const step = parents(
				[below.geography, below.release],
				[target.geography, target.release],
				true,
			);
			return new Map(
				[...lower].map(([code, ups]) => [
					code,
					[...new Set(ups.flatMap((up) => step.get(up) ?? []))],
				]),
			);
		}
		return parents(
			["localAuthority", LOOKUP_AUTHORITIES],
			[target.geography, target.release],
			false,
		);
	};
	/** Each ward's area on a target, and the target areas left incomplete. */
	const placings = TARGETS.map((target) => {
		const upOf = upOfTarget(target);
		const areaOf = new Map<string, string>();
		const blocked = new Set<string>();
		for (const ward of wardVersions.keys()) {
			const authorities = authorityOf.get(ward) ?? [];
			const ups =
				upOf === undefined
					? authorities
					: authorities.flatMap((code) => upOf.get(code) ?? []);
			if (ups.length === 1) areaOf.set(ward, ups[0]);
			else for (const up of ups) blocked.add(up);
		}
		return {
			...target,
			releaseId: releaseId(target.geography, target.release),
			versions: versions(target.geography, target.release),
			areaOf,
			blocked,
		};
	});

	const models = database
		.prepare(
			`SELECT method, 'ward-' || model AS id, bound_factor
			FROM notional_component.notional_model ORDER BY model`,
		)
		.all() as { method: string; id: string; bound_factor: number }[];
	const periodsOf = database.prepare(
		`SELECT DISTINCT period FROM notional_component.ward_estimate
		WHERE method = ? AND release = ? ORDER BY period`,
	);
	/**
	 * The pieces' votes summed onto the 2024 seats, as if each seat were a
	 * ward. The 2019 notionals there come from `copyNotional.ts`.
	 */
	const seatEstimatesOf = database.prepare(
		`SELECT target_seat AS ward, party, sum(votes) AS votes, sum(at_risk) AS risk
		FROM notional_component.ward_estimate_piece
		WHERE method = ? AND period = ? AND release = ?
		GROUP BY target_seat, party`,
	);
	const estimatesOf = database.prepare(
		`SELECT ward, party, votes, at_risk AS risk FROM notional_component.ward_estimate
		WHERE method = ? AND period = ? AND release = ?`,
	);
	const published = database.prepare(`
		SELECT s.id, s.dataset_id, p.id AS period_id
		FROM series s JOIN period p ON p.label = ?
		WHERE s.key = ? AND s.method = 'published'
	`);
	const measureId = (slug: string) => {
		const row = database
			.prepare("SELECT id FROM measure WHERE slug = ?")
			.get(slug);
		if (!row) throw stale(`the ${slug} measure`);
		return Number(row.id);
	};
	const measures = {
		"party-votes": measureId("party-votes"),
		"valid-votes": measureId("valid-votes"),
	};
	const insertSeries = database.prepare(`
		INSERT INTO series (id, dataset_id, measure_id, release_id, method, derived_from_id, key)
		VALUES (?, ?, ?, ?, 'modelled', ?, ?)
	`);
	const insertMembers = database.prepare(`
		INSERT INTO series_member (series_id, dimension_id, member_id)
		SELECT ?, dimension_id, member_id FROM series_member WHERE series_id = ?
	`);
	const insertSeriesModel = database.prepare(
		"INSERT INTO series_model VALUES (?, ?)",
	);
	const insertObservation = database.prepare(`
		INSERT INTO observation (series_id, area_version_id, period_id, value, status_id, lower, upper)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`);

	const written = new Set<string>();
	for (const model of models)
		for (const { period } of periodsOf.all(model.method, WARDS) as {
			period: string;
		}[]) {
			const seats = seatsOf(period);
			const estimates = estimatesOf.all(
				model.method,
				period,
				WARDS,
			) as Estimate[];
			const estimated = new Set(estimates.map((one) => one.ward));
			// A party's and the valid votes' sums on each area set, by area.
			const write = (
				measure: keyof typeof measures,
				party: string | undefined,
				geography: string,
				release: string,
				targetRelease: number,
				versionOf: Map<string, number>,
				sums: Map<string, Sum>,
			) => {
				const dimensions = `constituency:${seats}${party ? `/party=${party}` : ""}`;
				const source = published.get(
					period,
					`general-election/${measure}/${dimensions}`,
				) as
					| { id: number; dataset_id: number; period_id: number }
					| undefined;
				if (!source)
					throw stale(
						`the published ${measure} series ${dimensions}`,
					);
				const key = `general-election/${measure}/${dimensions}~${model.id}:${geography}:${release}`;
				const id = ids.series.assign(key);
				// The earlier elections share a published series, so its estimate
				// is one series over their periods.
				if (!written.has(key)) {
					written.add(key);
					insertSeries.run(
						id,
						source.dataset_id,
						measures[measure],
						targetRelease,
						source.id,
						key,
					);
					insertMembers.run(id, source.id);
					insertSeriesModel.run(id, model.id);
				}
				for (const [code, { votes, risk }] of sums) {
					const version = versionOf.get(code);
					if (version === undefined)
						throw stale(`${code} on ${geography} ${release}`);
					const spread = model.bound_factor * risk;
					insertObservation.run(
						id,
						version,
						source.period_id,
						votes,
						risk > 0 ? 2 : 6,
						risk > 0 ? Math.max(0, votes - spread) : null,
						risk > 0 ? votes + spread : null,
					);
				}
			};
			const sumOnto = (
				areaOf: (ward: string) => string | undefined,
				rows = estimates,
			) => {
				const byParty = new Map<string, Map<string, Sum>>();
				const valid = new Map<string, Sum>();
				const add = (
					into: Map<string, Sum>,
					code: string,
					one: Estimate,
				) => {
					const sum = into.get(code) ?? { votes: 0, risk: 0 };
					sum.votes += one.votes;
					sum.risk += one.risk;
					into.set(code, sum);
				};
				for (const one of rows) {
					const code = areaOf(one.ward);
					if (code === undefined) continue;
					let party = byParty.get(one.party);
					if (!party) byParty.set(one.party, (party = new Map()));
					add(party, code, one);
					add(valid, code, one);
				}
				return { byParty, valid };
			};
			const wardRelease = releaseId("ward", WARDS);
			const onWards = sumOnto((ward) => ward);
			for (const [party, sums] of onWards.byParty)
				write(
					"party-votes",
					party,
					"ward",
					WARDS,
					wardRelease,
					wardVersions,
					sums,
				);
			write(
				"valid-votes",
				undefined,
				"ward",
				WARDS,
				wardRelease,
				wardVersions,
				onWards.valid,
			);
			if ((EARLIER_DAYS as readonly string[]).includes(period)) {
				const onSeats = sumOnto(
					(seat) => seat,
					seatEstimatesOf.all(
						model.method,
						period,
						WARDS,
					) as Estimate[],
				);
				for (const [party, sums] of onSeats.byParty)
					write(
						"party-votes",
						party,
						"constituency",
						NEW_SEATS,
						seatRelease,
						seatVersions,
						sums,
					);
				write(
					"valid-votes",
					undefined,
					"constituency",
					NEW_SEATS,
					seatRelease,
					seatVersions,
					onSeats.valid,
				);
			}
			for (const target of placings) {
				// An area with a ward left out, or one it shares, is left empty.
				const incomplete = new Set(target.blocked);
				for (const [ward, code] of target.areaOf)
					if (!estimated.has(ward)) incomplete.add(code);
				const onTarget = sumOnto((ward) => {
					const code = target.areaOf.get(ward);
					return code === undefined || incomplete.has(code)
						? undefined
						: code;
				});
				for (const [party, sums] of onTarget.byParty)
					write(
						"party-votes",
						party,
						target.geography,
						target.release,
						target.releaseId,
						target.versions,
						sums,
					);
				write(
					"valid-votes",
					undefined,
					target.geography,
					target.release,
					target.releaseId,
					target.versions,
					onTarget.valid,
				);
			}
		}
};
