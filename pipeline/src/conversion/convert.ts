import type { BlockReason, Step, StepEdge } from "./crosswalkSteps.ts";

/**
 * Carries a set of values through crosswalk steps onto the last step's areas.
 *
 * A target gets a value only when every source area that feeds it has one.
 * A missing or blocked feeder leaves the target without a value and with a
 * reason, never with a partial sum.
 */

/** A value on an area, with what the conversion did to it so far. */
export type CarriedValue = {
	value: number;
	/**
	 * How much of the value passed through a split and so could be in the
	 * wrong area.
	 */
	atRisk: number;
	/**
	 * How much of the value was carried whole from an area that a crosswalk's
	 * pruned pairs put partly elsewhere. It errs one way: the value is too
	 * high by about this much.
	 */
	pruned: number;
	/**
	 * How much of the value was carried by an edge that is not an exact
	 * regrouping, a split or a pruned pair, at any step. Unlike `atRisk` it is
	 * the whole mass that took such an edge, not the part of it that could be
	 * wrong, so `1 - estimated / value` is the share regrouped exactly.
	 */
	estimated: number;
	/** The crosswalks whose splits the value passed through. */
	splits: ReadonlySet<number>;
	/** How many source areas contributed. */
	inputs: number;
};

/** Why a target area has no value. */
export type GapReason =
	| BlockReason
	/** A feeding source area has no value, while others do. */
	| "missing-input";

export type ConvertedValues = {
	values: Map<number, CarriedValue>;
	/** Target areas left without a value, though some input reached them. */
	gaps: Map<number, GapReason>;
	/** Areas with a value that no crosswalk edge carried anywhere, by step. */
	uncarried: number[][];
};

const NO_SPLITS: ReadonlySet<number> = new Set();

export const startValues = (
	values: Iterable<readonly [number, number]>,
): Map<number, CarriedValue> => {
	const started = new Map<number, CarriedValue>();
	for (const [area, value] of values)
		started.set(area, {
			value,
			atRisk: 0,
			pruned: 0,
			estimated: 0,
			splits: NO_SPLITS,
			inputs: 1,
		});
	return started;
};

/** What a target has gathered from the edges that reach it, before it is settled. */
export type Tally = Omit<CarriedValue, "splits"> & {
	splits: Set<number> | undefined;
};

export const newTally = (): Tally => ({
	value: 0,
	atRisk: 0,
	pruned: 0,
	estimated: 0,
	splits: undefined,
	inputs: 0,
});

/**
 * Adds what one edge takes of a carried value to the target's tally. This is
 * the one place that composes weights and accumulates error along a route, so
 * a value converted through steps and a stored chain agree. Every field is
 * linear in the carried value.
 */
export const carryOverEdge = (
	tally: Tally,
	carried: CarriedValue,
	edge: StepEdge,
) => {
	tally.value += carried.value * edge.weight;
	tally.atRisk += carried.atRisk * edge.weight + carried.value * edge.risk;
	tally.pruned += carried.pruned * edge.weight + carried.value * edge.pruned;
	const inexact = edge.risk > 0 || edge.pruned > 0;
	tally.estimated +=
		carried.estimated * edge.weight +
		(inexact ? carried.value * edge.weight : 0);
	tally.inputs += carried.inputs;
	if (inexact) (tally.splits ??= new Set()).add(edge.crosswalk);
	for (const id of carried.splits) (tally.splits ??= new Set()).add(id);
};

export const settle = (tally: Tally): CarriedValue => ({
	...tally,
	splits: tally.splits ?? NO_SPLITS,
});

const throughStep = (
	step: Step,
	held: Map<number, CarriedValue>,
	gaps: Map<number, GapReason>,
) => {
	const next = new Map<number, CarriedValue>();
	const nextGaps = new Map<number, GapReason>();
	const uncarried: number[] = [];
	// A gap is carried forward to everything it would have fed.
	for (const [area, reason] of gaps)
		for (const target of step.edges.get(area)?.map((edge) => edge.to) ??
			step.blocked.get(area)?.targets ??
			[])
			nextGaps.set(target, nextGaps.get(target) ?? reason);
	for (const [area, blocked] of step.blocked)
		if (held.has(area))
			for (const target of blocked.targets)
				nextGaps.set(target, nextGaps.get(target) ?? blocked.reason);
	const targets = new Set<number>();
	for (const area of held.keys()) {
		const edges = step.edges.get(area);
		if (edges) for (const edge of edges) targets.add(edge.to);
		else if (!step.blocked.has(area) && !step.partial) uncarried.push(area);
	}
	for (const target of targets) {
		if (nextGaps.has(target)) continue;
		const tally = newTally();
		let missing = false;
		for (const source of step.feeders.get(target) ?? []) {
			const carried = held.get(source);
			if (!carried) {
				missing = true;
				break;
			}
			for (const edge of step.edges.get(source) ?? [])
				if (edge.to === target) carryOverEdge(tally, carried, edge);
		}
		if (missing) nextGaps.set(target, "missing-input");
		else next.set(target, settle(tally));
	}
	return { next, nextGaps, uncarried };
};

/** True where no split or pruned pair touched the value: an exact regrouping. */
export const isRegrouped = (value: Pick<CarriedValue, "atRisk" | "pruned">) =>
	value.atRisk === 0 && value.pruned === 0;

/** Carry values on the first step's source areas through every step. */
export const convertThroughSteps = (
	steps: readonly Step[],
	values: Map<number, CarriedValue>,
): ConvertedValues => {
	let held = values;
	let gaps = new Map<number, GapReason>();
	const uncarried: number[][] = [];
	for (const step of steps) {
		const result = throughStep(step, held, gaps);
		held = result.next;
		gaps = result.nextGaps;
		uncarried.push(result.uncarried);
	}
	return { values: held, gaps, uncarried };
};

/** Why a target area has no rebuilt mean. */
export type MeanGapReason =
	| GapReason
	/** The mean or its weight passed through a split. */
	| "unmeasured-split"
	/** The converted weight is not above zero. */
	| "no-denominator";

export type ConvertedMeans = {
	values: Map<number, number>;
	gaps: Map<number, MeanGapReason>;
	/**
	 * Areas holding a mean or a weight that no step carried anywhere, by the
	 * step that dropped them, each area once.
	 */
	uncarried: number[][];
};

/**
 * Rebuild a weighted mean on the last step's areas: the sum of each source
 * area's mean times its weight, over the sum of the weights.
 *
 * A source area takes part only with both its mean and its weight. One that
 * holds a single half is a missing input to every target it feeds. Only an
 * exact regrouping gives a value, because no split of a mean is measured.
 */
export const convertWeightedMeans = (
	steps: readonly Step[],
	means: ReadonlyMap<number, number>,
	weights: ReadonlyMap<number, number>,
): ConvertedMeans => {
	const paired = [...means].filter(([area]) => weights.has(area));
	const tops = convertThroughSteps(
		steps,
		startValues(
			paired.map(([area, mean]) => [area, mean * weights.get(area)!]),
		),
	);
	const bottoms = convertThroughSteps(
		steps,
		startValues(paired.map(([area]) => [area, weights.get(area)!])),
	);
	const values = new Map<number, number>();
	const gaps = new Map<number, MeanGapReason>(tops.gaps);
	const dropped = new Set<number>();
	const uncarried: number[][] = steps.map(() => []);
	const drop = (byStep: readonly number[][]) =>
		byStep.forEach((areas, step) => {
			for (const area of areas)
				if (!dropped.has(area)) {
					dropped.add(area);
					uncarried[step]!.push(area);
				}
		});
	drop(tops.uncarried);
	for (const [area, top] of tops.values) {
		const bottom = bottoms.values.get(area)!;
		if (!isRegrouped(top) || !isRegrouped(bottom))
			gaps.set(area, "unmeasured-split");
		else if (bottom.value <= 0) gaps.set(area, "no-denominator");
		else values.set(area, top.value / bottom.value);
	}
	// Whatever an area holding one half alone reaches is left without a value.
	for (const half of [means, weights]) {
		const reached = convertThroughSteps(steps, startValues(half));
		drop(reached.uncarried);
		for (const [area, reason] of reached.gaps)
			if (!values.has(area) && !gaps.has(area)) gaps.set(area, reason);
		for (const area of reached.values.keys())
			if (!values.has(area) && !gaps.has(area))
				gaps.set(area, "missing-input");
	}
	return { values, gaps, uncarried };
};
