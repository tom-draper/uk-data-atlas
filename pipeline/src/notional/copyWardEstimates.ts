import type { DatabaseSync } from "node:sqlite";
import type { IdRegistries } from "../ids/idRegistries.ts";
import { assertNothingPassesAsPublished } from "../conversion/storeConverted.ts";
import { seatsOf } from "./inputs.ts";

const ABOUT =
	"Estimated general election vote shares on wards. Constituency votes are raked over local contest pieces and split between wards by adult population, see docs/notional-elections.md.";

type WardSeries = {
	period: string;
	release: string;
	party: string;
	n: number;
};

export const copyWardEstimates = (
	database: DatabaseSync,
	ids: IdRegistries,
) => {
	const stale = (what: string) =>
		new Error(
			`The general election ward estimates need ${what}: rebuild notional-elections`,
		);
	const models = database
		.prepare(
			`
		SELECT method, 'ward-' || model AS id, licence_id, bound_factor
		FROM notional_component.notional_model ORDER BY model
	`,
		)
		.all() as {
		method: string;
		id: string;
		licence_id: string | null;
		bound_factor: number;
	}[];
	const insertModel = database.prepare(
		"INSERT INTO model VALUES (?, ?, ?, ?, ?)",
	);
	const insertInputs = database.prepare(`
		INSERT INTO model_input
		SELECT ?1, role, key FROM notional_component.notional_input WHERE method = ?2
		UNION
		SELECT ?1, role, key FROM notional_component.ward_estimate_input WHERE method = ?2
	`);
	const groups = database.prepare(`
		SELECT period, release, party, count(*) AS n FROM notional_component.ward_estimate
		WHERE method = ? GROUP BY period, release, party ORDER BY period, release, party
	`);
	const source = database.prepare(`
		SELECT s.id, s.dataset_id, r.id AS release_id, p.id AS period_id
		FROM series s
		JOIN area_release r ON r.geography = 'ward' AND r.release = ?
		JOIN period p ON p.label = ?
		WHERE s.key = ? AND s.method = 'published'
	`);
	const shareMeasure = database
		.prepare("SELECT id FROM measure WHERE slug = 'party-vote-share'")
		.get();
	if (!shareMeasure) throw stale("the party-vote-share measure");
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
	const insertObservations = database.prepare(`
		INSERT INTO observation (series_id, area_version_id, period_id, value, status_id, lower, upper)
		SELECT ?, v.id, ?, e.share,
			CASE WHEN e.at_risk > 0 THEN 2 ELSE 6 END,
			CASE WHEN e.at_risk > 0 THEN e.lower END,
			CASE WHEN e.at_risk > 0 THEN e.upper END
		FROM notional_component.ward_estimate e
		CROSS JOIN area a ON a.code = e.ward
		CROSS JOIN area_version v ON v.area_id = a.id AND v.release_id = ?
		WHERE e.method = ? AND e.period = ? AND e.release = ? AND e.party = ?
	`);
	const written = new Set<string>();
	for (const model of models) {
		insertModel.run(
			model.id,
			model.licence_id
				? "General election ward estimates with CC BY-SA local results"
				: "Open general election ward estimates",
			model.licence_id,
			model.bound_factor,
			ABOUT,
		);
		insertInputs.run({ "?1": model.id, "?2": model.method });
		for (const { period, release, party, n } of groups.all(
			model.method,
		) as WardSeries[]) {
			const dimensions = `constituency:${seatsOf(period)}/party=${party}`;
			const published = source.get(
				release,
				period,
				`general-election/party-votes/${dimensions}`,
			) as
				| {
						id: number;
						dataset_id: number;
						release_id: number;
						period_id: number;
				  }
				| undefined;
			if (!published)
				throw stale(
					`the published ${party} series or ward release ${release} for ${period}`,
				);
			const key = `general-election/party-vote-share/${dimensions}~${model.id}:ward:${release}`;
			const id = ids.series.assign(key);
			// The earlier elections share a published series, so its estimate
			// is one series over their periods.
			if (!written.has(key)) {
				written.add(key);
				insertSeries.run(
					id,
					published.dataset_id,
					Number(shareMeasure.id),
					published.release_id,
					published.id,
					key,
				);
				insertMembers.run(id, published.id);
				insertSeriesModel.run(id, model.id);
			}
			const inserted = insertObservations.run(
				id,
				published.period_id,
				published.release_id,
				model.method,
				period,
				release,
				party,
			);
			if (Number(inserted.changes) !== n)
				throw stale(`all wards in ${release}`);
		}
	}
	assertNothingPassesAsPublished(database);
};
