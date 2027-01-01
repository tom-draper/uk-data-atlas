import type { BlockReason, Step, StepEdge } from "./crosswalkSteps.ts";

/**
 * Carries a set of values through crosswalk steps onto the last step's areas.
 *
 * A target gets a value only when every source area that feeds it has one.
 * A missing or blocked feeder leaves the target without a value and with a
 * reason, never with a partial sum. A feeder that the step before reached by
 * no edge at all holds nothing, not a missing value: a best-fit lookup puts
 * each area whole in one target, so a small ward can be given no area, and
 * that ward adds nothing to its local authority.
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
	/**
	 * The splits whose pieces have not all come back together, by split. All
	 * of `atRisk` is held here, so a split that lands whole drops out of it.
	 */
	open: ReadonlyMap<number, OpenSplit>;
	/** How many source areas contributed. */
	inputs: number;
};

/**
 * What a value holds of one split of one source area. A split's pieces can
 * meet again later in the route, as a county split into its districts meets
 * again in its region. Once every piece is on one area the split put nothing
 * in the wrong place, so its risk is dropped and the value can be exact.
 */
export type OpenSplit = {
	crosswalk: number;
	/** The share of the split area's value held here. 1 once it is whole. */
	share: number;
	/** The part of the value's `atRisk` this split gave it. */
	atRisk: number;
	/** The part of the value's `estimated` this split gave it. */
	estimated: number;
};

/** A share this close to 1 is a split whose pieces have all come together. */
const WHOLE_AGAIN = 1 - 1e-9;

/** One key per split: the crosswalk and the area it split. */
const splitKey = (crosswalk: number, source: number) =>
	crosswalk * 2 ** 32 + source;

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

const NO_SPLITS = new Set<number>();
const NO_OPEN = new Map<number, OpenSplit>();

const startValue = (value: number): CarriedValue => ({
	value,
	atRisk: 0,
	pruned: 0,
	estimated: 0,
	splits: NO_SPLITS,
	open: NO_OPEN,
	inputs: 1,
});

/** An ordered set of values keyed by source area. */
export interface AreaValues<Value = number> extends Iterable<[number, Value]> {
	readonly size: number;
	get(area: number): Value | undefined;
	has(area: number): boolean;
	keys(): Iterable<number>;
}

export const startValues = (
	values: Iterable<readonly [number, number]>,
): Map<number, CarriedValue> => {
	const started = new Map<number, CarriedValue>();
	for (const [area, value] of values) started.set(area, startValue(value));
	return started;
};

/** What a target has gathered from the edges that reach it, before it is settled. */
export type Tally = Omit<CarriedValue, "splits" | "open"> & {
	splits: Set<number> | undefined;
	open: Map<number, OpenSplit> | undefined;
};

export const newTally = (): Tally => ({
	value: 0,
	atRisk: 0,
	pruned: 0,
	estimated: 0,
	splits: undefined,
	open: undefined,
	inputs: 0,
});

const addOpen = (
	tally: Tally,
	key: number,
	crosswalk: number,
	share: number,
	atRisk: number,
	estimated: number,
) => {
	const open = (tally.open ??= new Map());
	const held = open.get(key);
	if (held) {
		held.share += share;
		held.atRisk += atRisk;
		held.estimated += estimated;
	} else open.set(key, { crosswalk, share, atRisk, estimated });
};

/**
 * Adds what one edge takes of a carried value, held on `source`, to the
 * target's tally. This is the one place that composes weights and accumulates
 * error along a route, so a value converted through steps and a stored chain
 * agree. Every field is linear in the carried value.
 */
export const carryOverEdge = (
	tally: Tally,
	carried: number | CarriedValue,
	edge: StepEdge,
	source: number,
) => {
	const previous = typeof carried === "number" ? undefined : carried;
	const value = typeof carried === "number" ? carried : carried.value;
	if (
		previous === undefined &&
		edge.weight === 1 &&
		edge.risk === 0 &&
		edge.pruned === 0 &&
		Number.isFinite(value)
	) {
		tally.value += value;
		tally.inputs += 1;
		return;
	}
	const weighted = value * edge.weight;
	const risk = value * edge.risk;
	tally.value += weighted;
	tally.atRisk += (previous?.atRisk ?? 0) * edge.weight + risk;
	tally.pruned += (previous?.pruned ?? 0) * edge.weight + value * edge.pruned;
	const inexact = edge.risk > 0 || edge.pruned > 0;
	const estimated = inexact ? weighted : 0;
	tally.estimated += (previous?.estimated ?? 0) * edge.weight + estimated;
	tally.inputs += previous?.inputs ?? 1;
	if (inexact) (tally.splits ??= new Set()).add(edge.crosswalk);
	if (previous?.splits.size)
		for (const id of previous.splits) (tally.splits ??= new Set()).add(id);
	if (previous?.open.size)
		for (const [key, open] of previous.open)
			addOpen(
				tally,
				key,
				open.crosswalk,
				open.share * edge.weight,
				open.atRisk * edge.weight,
				open.estimated * edge.weight,
			);
	if (edge.risk > 0)
		addOpen(
			tally,
			splitKey(edge.crosswalk, source),
			edge.crosswalk,
			edge.weight,
			risk,
			estimated,
		);
};

/**
 * The tally as a value. A split whose pieces are all here again is closed:
 * its risk and estimate are taken off, and its crosswalk with them where no
 * other open split or pruned pair of the value still names it.
 */
export const settle = (tally: Tally): CarriedValue => {
	if (!tally.open)
		return {
			value: tally.value,
			atRisk: tally.atRisk,
			pruned: tally.pruned,
			estimated: tally.estimated,
			splits: tally.splits ?? NO_SPLITS,
			open: NO_OPEN,
			inputs: tally.inputs,
		};
	const closed = new Set<number>();
	let atRisk = 0;
	for (const [key, open] of tally.open)
		if (open.share >= WHOLE_AGAIN) {
			tally.open.delete(key);
			tally.estimated -= open.estimated;
			closed.add(open.crosswalk);
		} else atRisk += open.atRisk;
	const stillOpen = new Set(
		[...tally.open.values()].map((open) => open.crosswalk),
	);
	if (tally.splits && tally.pruned === 0)
		for (const crosswalk of closed)
			if (!stillOpen.has(crosswalk)) tally.splits.delete(crosswalk);
	return {
		...tally,
		atRisk,
		estimated: Math.max(0, tally.estimated),
		splits: tally.splits?.size ? tally.splits : NO_SPLITS,
		open: tally.open.size > 0 ? tally.open : NO_OPEN,
	};
};

/**
 * A value held whole by one of several areas, though which one is not known.
 * A membership lookup that lists an area under several targets, each as the
 * whole area, says only that the area lies within them together, so its value
 * waits on those targets until a later step joins them into one area, and
 * lands there whole. Until then each member is short by it.
 */
export type Group = {
	carried: CarriedValue;
	/**
	 * The areas, at the current step, that together hold the value. Moved on
	 * in place, so the areas short of the group still name it.
	 */
	members: readonly number[];
	/** Earlier groups the value was itself short of. */
	owes: ReadonlySet<Group>;
};

/** Edge for a group landing whole on the one area that holds all its members. */
const WHOLE: StepEdge = {
	to: -1,
	weight: 1,
	risk: 0,
	pruned: 0,
	crosswalk: -1,
};

/**
 * Where a group's members go through a step: the targets they reach, or why
 * the group can go no further. A member that is blocked for any reason but
 * ambiguous membership, or that no crosswalk carries, loses the value.
 */
export const advanceGroup = (
	step: Step,
	members: readonly number[],
	isGap: (area: number) => boolean = () => false,
): {
	image: Set<number>;
	lost?: BlockReason | "not-in-crosswalk" | GapReason;
} => {
	const image = new Set<number>();
	let lost: BlockReason | "not-in-crosswalk" | GapReason | undefined;
	for (const member of members) {
		const edges = step.edges.get(member);
		const blocked = step.blocked.get(member);
		if (edges) for (const edge of edges) image.add(edge.to);
		else if (blocked) {
			for (const target of blocked.targets) image.add(target);
			if (blocked.reason !== "ambiguous-membership")
				lost ??= blocked.reason;
		} else lost ??= "not-in-crosswalk";
		if (isGap(member)) lost ??= "missing-input";
	}
	return lost ? { image, lost } : { image };
};

/** Lands a group's value whole on one area's tally. */
export const landGroup = (tally: Tally, group: Group) =>
	carryOverEdge(tally, group.carried, WHOLE, -1);

// Steps are shared across routes. Index which ones can use a plain sum
// without inspecting weights again for every area, period and series.
const wholeSteps = new WeakMap<Step["edges"], boolean>();
const carriesWholeAreas = (step: Step) => {
	if (step.blocked.size > 0) return false;
	const cached = wholeSteps.get(step.edges);
	if (cached !== undefined) return cached;
	let whole = true;
	for (const edges of step.edges.values()) {
		const edge = edges[0];
		if (
			edges.length !== 1 ||
			!edge ||
			edge.weight !== 1 ||
			edge.risk !== 0 ||
			edge.pruned !== 0
		) {
			whole = false;
			break;
		}
	}
	wholeSteps.set(step.edges, whole);
	return whole;
};

const sumWholeAreas = (
	step: Step,
	previous: Step | undefined,
	held: AreaValues<number | CarriedValue>,
	gaps: Map<number, GapReason>,
) => {
	const next = new Map<number, number>();
	const nextGaps = new Map<number, GapReason>();
	const uncarried: number[] = [];
	for (const [area, reason] of gaps) {
		const edge = step.edges.get(area)?.[0];
		if (edge && !nextGaps.has(edge.to)) nextGaps.set(edge.to, reason);
	}
	for (const area of held.keys()) {
		const edge = step.edges.get(area)?.[0];
		if (edge) next.set(edge.to, 0);
		else if (!step.partial && !step.outside?.has(area))
			uncarried.push(area);
	}
	for (const target of next.keys()) {
		if (nextGaps.has(target)) {
			next.delete(target);
			continue;
		}
		let sum = 0;
		// Keep feeder order, including for floating point sums in later hops.
		for (const source of step.feeders.get(target) ?? []) {
			const carried = held.get(source);
			if (carried === undefined) {
				if (previous && !previous.feeders.has(source)) continue;
				nextGaps.set(target, "missing-input");
				next.delete(target);
				break;
			}
			if (typeof carried !== "number" || !Number.isFinite(carried))
				return;
			sum += carried;
		}
		if (next.has(target)) next.set(target, sum);
	}
	return { next, nextGaps, uncarried };
};

const throughStep = (
	step: Step,
	previous: Step | undefined,
	held: AreaValues<number | CarriedValue>,
	gaps: Map<number, GapReason>,
	groups: readonly Group[],
	owed: Map<number, ReadonlySet<Group>>,
	numeric: boolean,
) => {
	if (
		numeric &&
		groups.length === 0 &&
		owed.size === 0 &&
		carriesWholeAreas(step)
	) {
		const result = sumWholeAreas(step, previous, held, gaps);
		if (result)
			return {
				...result,
				nextGroups: [],
				nextOwed: new Map<number, Set<Group>>(),
			};
	}
	const next = new Map<number, number | CarriedValue>();
	const nextGaps = new Map<number, GapReason>();
	const nextGroups: Group[] = [];
	const nextOwed = new Map<number, Set<Group>>();
	const uncarried: number[] = [];
	const owe = (area: number, group: Group) => {
		const owes = nextOwed.get(area);
		if (owes) owes.add(group);
		else nextOwed.set(area, new Set([group]));
	};
	// A gap is carried forward to everything it would have fed.
	for (const [area, reason] of gaps)
		for (const target of step.edges.get(area)?.map((edge) => edge.to) ??
			step.blocked.get(area)?.targets ??
			[])
			nextGaps.set(target, nextGaps.get(target) ?? reason);
	for (const [area, blocked] of step.blocked) {
		const carried = held.get(area);
		if (carried === undefined) continue;
		if (blocked.reason === "ambiguous-membership") {
			const group: Group = {
				carried:
					typeof carried === "number" ? startValue(carried) : carried,
				members: blocked.targets,
				owes: owed.get(area) ?? new Set(),
			};
			nextGroups.push(group);
			for (const target of blocked.targets) owe(target, group);
		} else
			for (const target of blocked.targets)
				nextGaps.set(target, nextGaps.get(target) ?? blocked.reason);
	}
	const landed = new Map<number, Group[]>();
	for (const group of groups) {
		const { image, lost } = advanceGroup(step, group.members, (area) =>
			gaps.has(area),
		);
		if (lost)
			for (const target of image)
				nextGaps.set(
					target,
					nextGaps.get(target) ?? "ambiguous-membership",
				);
		else if (image.size === 1) {
			const [target] = image as Set<number>;
			const onTarget = landed.get(target!);
			if (onTarget) onTarget.push(group);
			else landed.set(target!, [group]);
		} else {
			group.members = [...image];
			nextGroups.push(group);
			for (const target of image) owe(target, group);
		}
	}
	const targets = new Set(nextOwed.keys());
	for (const target of landed.keys()) targets.add(target);
	for (const area of held.keys()) {
		const edges = step.edges.get(area);
		if (edges) for (const edge of edges) targets.add(edge.to);
		else if (
			!step.blocked.has(area) &&
			!step.partial &&
			!step.outside?.has(area)
		)
			uncarried.push(area);
	}
	for (const target of targets) {
		if (nextGaps.has(target)) {
			nextOwed.delete(target);
			continue;
		}
		let tally = numeric ? undefined : newTally();
		let sum = 0;
		let owes = nextOwed.get(target);
		let missing = false;
		for (const source of step.feeders.get(target) ?? []) {
			const carried = held.get(source);
			if (carried === undefined) {
				// The step before gave this area nothing, so it adds nothing.
				if (previous && !previous.feeders.has(source)) continue;
				missing = true;
				break;
			}
			// An ambiguous member's value reaches its targets as a group.
			if (
				step.blocked.size > 0 &&
				step.blocked.get(source)?.reason === "ambiguous-membership"
			)
				continue;
			const edges = step.edges.get(source);
			if (edges) {
				for (const edge of edges) {
					if (edge.to !== target) continue;
					if (
						!tally &&
						typeof carried === "number" &&
						edge.weight === 1 &&
						edge.risk === 0 &&
						edge.pruned === 0 &&
						Number.isFinite(carried)
					) {
						sum += carried;
					} else {
						if (!tally) {
							tally = newTally();
							tally.value = sum;
						}
						carryOverEdge(tally, carried, edge, source);
					}
				}
			}
			if (owed.size > 0) {
				const earlier = owed.get(source);
				if (earlier)
					for (const group of earlier)
						(owes ??= new Set()).add(group);
			}
		}
		const groupsHere = landed.get(target) ?? [];
		if (groupsHere.length && !tally) {
			tally = newTally();
			tally.value = sum;
		}
		for (const group of groupsHere) {
			landGroup(tally!, group);
			for (const earlier of group.owes) (owes ??= new Set()).add(earlier);
		}
		if (owes) for (const group of groupsHere) owes.delete(group);
		if (missing) {
			nextGaps.set(target, "missing-input");
			nextOwed.delete(target);
			continue;
		}
		if (!tally) next.set(target, sum);
		else if (tally.open) next.set(target, settle(tally));
		else {
			// This tally is finished. Reuse it as the carried value when there
			// are no open splits to settle.
			tally.splits ??= NO_SPLITS;
			tally.open = NO_OPEN;
			next.set(target, tally as CarriedValue);
		}
		if (owes?.size) nextOwed.set(target, owes);
		else nextOwed.delete(target);
	}
	return { next, nextGaps, nextGroups, nextOwed, uncarried };
};

/** True where no split or pruned pair touched the value: an exact regrouping. */
export const isRegrouped = (value: Pick<CarriedValue, "atRisk" | "pruned">) =>
	value.atRisk === 0 && value.pruned === 0;

/** Carry values on the first step's source areas through every step. */
export const convertThroughSteps = (
	steps: readonly Step[],
	values: Map<number, CarriedValue>,
): ConvertedValues =>
	convertFromValues(steps, values, () => values) as ConvertedValues;

/** Numeric observations have no conversion metadata before the first step. */
export const convertObservations = (
	steps: readonly Step[],
	values: AreaValues,
): ConvertedValues =>
	convertFromValues(steps, values, () =>
		startValues(values),
	) as ConvertedValues;

/** Sum-only callers need no input counts. Keep whole regroupings numeric. */
export const convertObservationSums = (
	steps: readonly Step[],
	values: AreaValues,
) => convertFromValues(steps, values, () => new Map(values), true);

const convertFromValues = (
	steps: readonly Step[],
	values: AreaValues<number | CarriedValue>,
	unconverted: () => Map<number, number | CarriedValue>,
	numeric = false,
) => {
	let held: Map<number, number | CarriedValue> | undefined;
	let gaps = new Map<number, GapReason>();
	let groups: readonly Group[] = [];
	let owed = new Map<number, ReadonlySet<Group>>();
	const uncarried: number[][] = [];
	let previous: Step | undefined;
	for (const step of steps) {
		const result = throughStep(
			step,
			previous,
			held ?? values,
			gaps,
			groups,
			owed,
			numeric,
		);
		previous = step;
		held = result.next;
		gaps = result.nextGaps;
		groups = result.nextGroups;
		owed = result.nextOwed;
		uncarried.push(result.uncarried);
	}
	held ??= unconverted();
	// An area still short of a group's value has no value of its own.
	for (const area of owed.keys()) {
		held.delete(area);
		if (!gaps.has(area)) gaps.set(area, "ambiguous-membership");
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

const convertMeanParts = (
	steps: readonly Step[],
	means: AreaValues,
	weights: AreaValues,
	positiveWeightsOnly = false,
) => {
	const products = new Map<number, number>();
	const pairedWeights = new Map<number, number>();
	for (const [area, mean] of means) {
		const weight = weights.get(area);
		if (weight === undefined || (positiveWeightsOnly && !(weight > 0)))
			continue;
		products.set(area, mean * weight);
		pairedWeights.set(area, weight);
	}
	const pairedMeans = products.size;
	// A mean taken over nothing is not published, and adds nothing.
	if (!positiveWeightsOnly)
		for (const [area, weight] of weights)
			if (weight === 0 && !products.has(area)) {
				products.set(area, 0);
				pairedWeights.set(area, 0);
			}
	return {
		tops: convertObservations(steps, products),
		bottoms: convertObservations(steps, pairedWeights),
		pairedWeights,
		/** Whether an area holds a mean with no weight, or a weight with no mean. */
		unpaired: {
			means: means.size > pairedMeans,
			weights: weights.size > pairedWeights.size,
		},
	};
};

/**
 * Rebuild a weighted mean on the last step's areas: the sum of each source
 * area's mean times its weight, over the sum of the weights.
 *
 * A source area takes part only with both its mean and its weight. One that
 * holds a single half is a missing input to every target it feeds, except one
 * whose weight is zero: a ward with no sales has no mean price, and leaves the
 * mean of its local authority as it is. Only an exact regrouping gives a
 * value, because no split of a mean is measured.
 */
export const convertWeightedMeans = (
	steps: readonly Step[],
	means: AreaValues,
	weights: AreaValues,
): ConvertedMeans => {
	const { tops, bottoms, unpaired } = convertMeanParts(steps, means, weights);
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
	// A fully paired half has the same routes and gaps as the products.
	for (const half of [
		...(unpaired.means ? [means] : []),
		...(unpaired.weights ? [weights] : []),
	]) {
		const reached = convertObservations(steps, half);
		drop(reached.uncarried);
		for (const [area, reason] of reached.gaps)
			if (!values.has(area) && !gaps.has(area)) gaps.set(area, reason);
		for (const area of reached.values.keys())
			if (!values.has(area) && !gaps.has(area))
				gaps.set(area, "missing-input");
	}
	return { values, gaps, uncarried };
};

export type BoundedMean = { value: number; lower: number; upper: number };

/**
 * Means of whole source areas regrouped onto each target, weighted by a proxy
 * such as residents, where the weight the mean was taken over is not held.
 * A target gets a value only where every area feeding it reached it whole and
 * had both a mean and a weight. Any mean with positive weights lies between
 * the smallest and largest of its parts, so those are its bounds, whatever
 * the true weights were.
 */
export const convertProxyWeightedMeans = (
	steps: readonly Step[],
	means: AreaValues,
	weights: AreaValues,
): Map<number, BoundedMean> => {
	const { tops, bottoms, pairedWeights } = convertMeanParts(
		steps,
		means,
		weights,
		true,
	);
	// The one target each source area lands on, where it lands on one.
	const parts = new Map<
		number,
		{ lower: number; upper: number; weight: number }
	>();
	for (const [source, mean] of means) {
		const weight = pairedWeights.get(source);
		if (weight === undefined) continue;
		let at = new Set([source]);
		for (const step of steps) {
			const next = new Set<number>();
			for (const area of at)
				for (const edge of step.edges.get(area) ?? [])
					next.add(edge.to);
			at = next;
		}
		if (at.size !== 1) continue;
		const [target] = at as Set<number>;
		const part = parts.get(target!);
		if (part) {
			part.lower = Math.min(part.lower, mean);
			part.upper = Math.max(part.upper, mean);
			part.weight += weight;
		} else parts.set(target!, { lower: mean, upper: mean, weight });
	}
	const values = new Map<number, BoundedMean>();
	for (const [area, top] of tops.values) {
		const part = parts.get(area);
		const bottom = bottoms.values.get(area)!;
		// Every weight that reached the target is from a part traced to it,
		// so no part is missing from the bounds.
		if (
			!part ||
			!isRegrouped(top) ||
			!isRegrouped(bottom) ||
			bottom.value <= 0 ||
			Math.abs(part.weight - bottom.value) > 1e-6 * bottom.value
		)
			continue;
		const value = top.value / bottom.value;
		values.set(area, {
			value: Math.min(part.upper, Math.max(part.lower, value)),
			lower: part.lower,
			upper: part.upper,
		});
	}
	return values;
};
