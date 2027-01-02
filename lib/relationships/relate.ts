import {
	figureOf,
	measureOf,
	type CouncilRow,
	type Measure,
	type MeasureId,
} from "./measures";

/** A council placed on a plot, on each axis's own scale. */
export type Point = {
	council: CouncilRow;
	x: number;
	y: number;
	/** How far above the pattern it sits, in typical misses from the line. */
	above: number;
};

export type Relationship = {
	points: Point[];
	/** Pearson's correlation, from −1 to 1. */
	correlation: number;
	/** The line of best fit. */
	lineAt: (x: number) => number;
	slope: number;
};

/** A figure as its axis places it. */
export const toScale = (measure: Measure, value: number) =>
	measure.log ? Math.log10(value) : value;

const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

/** Every council with both figures, and the straight line through them. */
export function relate(
	councils: readonly CouncilRow[],
	xId: MeasureId,
	yId: MeasureId,
): Relationship {
	const xMeasure = measureOf(xId);
	const yMeasure = measureOf(yId);
	const placed = councils.flatMap((council) => {
		const x = figureOf(council, xId);
		const y = figureOf(council, yId);
		return x === null || y === null
			? []
			: [
					{
						council,
						x: toScale(xMeasure, x),
						y: toScale(yMeasure, y),
					},
				];
	});
	const meanX = mean(placed.map(({ x }) => x));
	const meanY = mean(placed.map(({ y }) => y));
	let xx = 0;
	let yy = 0;
	let xy = 0;
	for (const { x, y } of placed) {
		xx += (x - meanX) ** 2;
		yy += (y - meanY) ** 2;
		xy += (x - meanX) * (y - meanY);
	}
	const slope = xx === 0 ? 0 : xy / xx;
	const correlation = xx === 0 || yy === 0 ? 0 : xy / Math.sqrt(xx * yy);
	const lineAt = (x: number) => meanY + slope * (x - meanX);
	const miss =
		Math.sqrt(mean(placed.map(({ x, y }) => (y - lineAt(x)) ** 2))) || 1;
	return {
		points: placed.map((point) => ({
			...point,
			above: (point.y - lineAt(point.x)) / miss,
		})),
		correlation,
		lineAt,
		slope,
	};
}

export type Strength = "strong" | "clear" | "weak" | "none";

export function strengthOf(correlation: number): Strength {
	const size = Math.abs(correlation);
	if (size >= 0.7) return "strong";
	if (size >= 0.4) return "clear";
	return size >= 0.2 ? "weak" : "none";
}

/** "Where child poverty is higher, life expectancy tends to be lower." */
export function describe(x: Measure, y: Measure, correlation: number) {
	if (strengthOf(correlation) === "none")
		return `There is little link between ${x.subject} and ${y.subject}.`;
	return `Where ${x.subject} ${x.plural ? "are" : "is"} higher, ${y.subject} ${y.plural ? "tend" : "tends"} to be ${correlation > 0 ? "higher" : "lower"}.`;
}

const STEPS = [1, 2, 2.5, 5, 10];

/** Round figures to mark on an axis between two scaled ends. */
export function ticksBetween(measure: Measure, from: number, to: number) {
	if (measure.log) {
		const ticks: number[] = [];
		for (let power = Math.floor(from); power <= to; power++)
			for (const step of [1, 2, 5]) {
				const value = step * 10 ** power;
				if (Math.log10(value) >= from && Math.log10(value) <= to)
					ticks.push(value);
			}
		return ticks;
	}
	const rough = (to - from) / 6;
	const unit = 10 ** Math.floor(Math.log10(rough));
	const step = STEPS.map((size) => size * unit).find(
		(size) => size >= rough,
	)!;
	const ticks: number[] = [];
	for (let n = Math.ceil(from / step); n * step <= to; n++)
		ticks.push(Number((n * step).toPrecision(6)));
	return ticks;
}
