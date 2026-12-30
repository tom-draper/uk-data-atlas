/**
 * How a ranked map's values spread between its lowest and highest area, for
 * the strip of lines beside a place's figure.
 */

/** The strip's width in line positions, so nearby areas share a line. */
export const SPREAD_SLOTS = 100;

/** The shades a line can take, from few areas to many. */
export const SPREAD_SHADES = 3;

export type Spread = {
	low: number;
	/** Where the scale ends. Any value above it is drawn at the end. */
	high: number;
	/** Whether the scale stops short of the highest value. */
	capped: boolean;
	/** The positions to draw in each shade, lightest first. */
	shades: number[][];
};

/** A value's place along the scale, from 0 at the lowest to 1 at the end. */
export function spreadPosition(
	{ low, high }: Pick<Spread, "low" | "high">,
	value: number,
) {
	if (high <= low) return 0.5;
	return Math.min(1, Math.max(0, (value - low) / (high - low)));
}

/**
 * A few extreme areas can squash the rest into one corner. When all but 1% of
 * areas fit in the lower half of the range, the scale ends at that 99th
 * percentile.
 */
export function spreadOf(values: readonly number[]): Spread {
	const sorted = [...values].sort((a, b) => a - b);
	const low = sorted[0] ?? 0;
	const highest = sorted.at(-1) ?? 0;
	const nearlyAll = sorted[Math.floor((sorted.length - 1) * 0.99)] ?? highest;
	const capped = nearlyAll > low && nearlyAll - low < (highest - low) / 2;
	const high = capped ? nearlyAll : highest;

	const counts = new Map<number, number>();
	for (const value of sorted) {
		const slot = Math.round(
			spreadPosition({ low, high }, value) * SPREAD_SLOTS,
		);
		counts.set(slot, (counts.get(slot) ?? 0) + 1);
	}
	const most = Math.max(...counts.values());
	const shades: number[][] = Array.from({ length: SPREAD_SHADES }, () => []);
	// By square root, so a lone area still differs from a small cluster.
	for (const [slot, count] of counts)
		shades[Math.ceil(Math.sqrt(count / most) * SPREAD_SHADES) - 1]!.push(
			slot,
		);
	return { low, high, capped, shades };
}
