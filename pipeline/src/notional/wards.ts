import type { Placement } from "../crosswalk-weights/weigh.ts";
import type { Estimate, Partition } from "./estimate.ts";
import type { NotionalInputs, Votes } from "./inputs.ts";

export type WardPiece = {
	ward: string;
	oldSeat: string;
	newSeat: string;
	votes: Votes;
	atRisk: boolean;
};

const add = (weights: Map<number, number>, ward: number, adults: number) =>
	weights.set(ward, (weights.get(ward) ?? 0) + adults);

const seatPair = (old: number, target: number) => `${old}|${target}`;
const inGreatBritain = (code: string) => /^[EWS]/.test(code);

/** Split the existing piece allocations by their atoms' adult population. */
export const wardPieces = (
	inputs: NotionalInputs,
	parts: Partition,
	estimate: Estimate,
	adults: Float64Array,
	placement: Placement,
) => {
	if (!parts.pieceOf)
		throw new Error("Missing ward estimate piece placement");
	const byPiece = parts.pieces.map(() => new Map<number, number>());
	const bySeatPair = new Map<string, Map<number, number>>();
	const byOldSeat = new Map<number, Set<number>>();
	let unplacedAdults = 0;
	for (let i = 0; i < parts.pieceOf.length; i++) {
		const index = parts.pieceOf[i]!;
		if (index < 0 || !(adults[i]! > 0)) continue;
		const piece = parts.pieces[index]!;
		if (!estimate.pieceVotes.has(piece)) continue;
		const ward = placement.area[i]!;
		if (ward < 0 || !inGreatBritain(placement.codes[ward]!)) {
			unplacedAdults += adults[i]!;
			continue;
		}
		add(byPiece[index]!, ward, adults[i]!);
		const pair = seatPair(piece.old, piece.new);
		if (!bySeatPair.has(pair)) bySeatPair.set(pair, new Map());
		add(bySeatPair.get(pair)!, ward, adults[i]!);
		if (!byOldSeat.has(piece.old)) byOldSeat.set(piece.old, new Set());
		byOldSeat.get(piece.old)!.add(ward);
	}
	const rows: WardPiece[] = [];
	for (const [index, piece] of parts.pieces.entries()) {
		const votes = estimate.pieceVotes.get(piece);
		if (!votes) continue;
		const oldSeat = inputs.oldSeats.codes[piece.old]!;
		const newSeat = inputs.newSeats.codes[piece.new]!;
		const pair = seatPair(piece.old, piece.new);
		const weights = byPiece[index]!.size
			? byPiece[index]!
			: bySeatPair.get(pair);
		if (!weights)
			throw new Error(
				`No ward placement for seat overlap ${oldSeat}/${newSeat}`,
			);
		const total = [...weights.values()].reduce(
			(sum, value) => sum + value,
			0,
		);
		for (const [ward, adults] of weights) {
			rows.push({
				ward: placement.codes[ward]!,
				oldSeat,
				newSeat,
				votes: Object.fromEntries(
					Object.entries(votes).map(([party, value]) => [
						party,
						value * (adults / total),
					]),
				),
				atRisk: byOldSeat.get(piece.old)!.size > 1,
			});
		}
	}
	return { rows, unplacedAdults };
};

/** Check the party counts on both seat frames, including seats with no ward rows. */
export const checkWardSeatTotals = (
	rows: readonly WardPiece[],
	published: Map<string, Votes>,
	notional: Estimate["seats"],
) => {
	const actual = new Map<string, Votes>();
	const target = new Map<string, Votes>();
	for (const row of rows) {
		if (!actual.has(row.oldSeat)) actual.set(row.oldSeat, {});
		if (!target.has(row.newSeat)) target.set(row.newSeat, {});
		const old = actual.get(row.oldSeat)!;
		const next = target.get(row.newSeat)!;
		for (const [party, votes] of Object.entries(row.votes)) {
			old[party] = (old[party] ?? 0) + votes;
			next[party] = (next[party] ?? 0) + votes;
		}
	}
	let maxError = 0;
	const check = (seat: string, expected: Votes, found: Votes = {}) => {
		for (const party of new Set([
			...Object.keys(expected),
			...Object.keys(found),
		])) {
			const error = Math.abs(
				(expected[party] ?? 0) - (found[party] ?? 0),
			);
			if (!Number.isFinite(error) || error > 1e-6)
				throw new Error(
					`Ward votes for ${seat} (${party}) differ from the seat result by ${error}`,
				);
			maxError = Math.max(maxError, error);
		}
	};
	for (const [seat, votes] of published)
		if (inGreatBritain(seat)) check(seat, votes, actual.get(seat));
	for (const [seat, result] of notional)
		check(seat, result.votes, target.get(seat));
	return maxError;
};
