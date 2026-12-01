import { DatabaseSync } from "node:sqlite";
import { weightsInput } from "../storage/modelInputRefs.ts";
import { notionalPath } from "./store.ts";
import type { WardPiece } from "./wards.ts";

export const WARD_COMPONENT_SCHEMA = `
CREATE TABLE ward_estimate_input (
	method TEXT NOT NULL,
	role TEXT NOT NULL,
	key TEXT NOT NULL,
	PRIMARY KEY (method, role, key)
);
CREATE TABLE ward_estimate_piece (
	method TEXT NOT NULL,
	period TEXT NOT NULL,
	release TEXT NOT NULL,
	ward TEXT NOT NULL,
	source_seat TEXT NOT NULL,
	target_seat TEXT NOT NULL,
	party TEXT NOT NULL,
	votes REAL NOT NULL,
	at_risk REAL NOT NULL,
	PRIMARY KEY (method, period, release, ward, source_seat, target_seat, party)
) WITHOUT ROWID;
CREATE TABLE ward_estimate (
	method TEXT NOT NULL,
	period TEXT NOT NULL,
	release TEXT NOT NULL,
	ward TEXT NOT NULL,
	party TEXT NOT NULL,
	votes REAL NOT NULL,
	at_risk REAL NOT NULL,
	share REAL NOT NULL CHECK (share BETWEEN 0 AND 100),
	lower REAL NOT NULL CHECK (lower BETWEEN 0 AND share),
	upper REAL NOT NULL CHECK (upper BETWEEN share AND 100),
	PRIMARY KEY (method, period, release, party, ward)
) WITHOUT ROWID;
`;

type WardEstimates = {
	method: string;
	period: string;
	release: string;
	rows: WardPiece[];
	inputs: readonly [role: string, key: string][];
};

export const writeWardEstimates = (
	root: string,
	estimates: Iterable<WardEstimates>,
) => {
	const database = new DatabaseSync(notionalPath(root));
	try {
		database.exec("BEGIN");
		database.exec(WARD_COMPONENT_SCHEMA);
		const put = database.prepare(`
			INSERT INTO ward_estimate_piece VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT DO UPDATE SET votes = votes + excluded.votes, at_risk = at_risk + excluded.at_risk
		`);
		const input = database.prepare(
			"INSERT OR IGNORE INTO ward_estimate_input VALUES (?, ?, ?)",
		);
		const aggregate = database.prepare(`
			INSERT INTO ward_estimate
			WITH parties AS (
				SELECT ward, party, sum(votes) AS votes, sum(at_risk) AS risk
				FROM ward_estimate_piece WHERE method = ?1 AND period = ?2 AND release = ?3
				GROUP BY ward, party
			), totals AS (
				SELECT *, sum(votes) OVER (PARTITION BY ward) AS total FROM parties
			)
			SELECT ?1, ?2, ?3, ward, party, votes, risk,
				100 * (votes / total),
				100 * (max(0, votes - bound_factor * risk) / total),
				100 * (min(total, votes + bound_factor * risk) / total)
			FROM totals JOIN notional_model ON method = ?1 WHERE total > 0
		`);
		for (const { method, period, release, rows, inputs } of estimates) {
			for (const [role, key] of inputs) input.run(method, role, key);
			input.run(
				method,
				"weights",
				weightsInput("population", `wards ${release}`),
			);
			for (const row of rows)
				for (const [party, value] of Object.entries(row.votes))
					put.run(
						method,
						period,
						release,
						row.ward,
						row.oldSeat,
						row.newSeat,
						party,
						value,
						row.atRisk ? value : 0,
					);
			aggregate.run({ "?1": method, "?2": period, "?3": release });
		}
		database.exec("COMMIT");
	} finally {
		database.close();
	}
};
