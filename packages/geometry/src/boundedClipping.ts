import { existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import {
	MessageChannel,
	receiveMessageOnPort,
	Worker,
	type MessagePort,
} from "node:worker_threads";
import type { MultiPolygon } from "polygon-clipping";
import type { GeometryBounds } from "@uk-data-atlas/geography";

/** Included in artifact provenance so results from older protocols are rebuilt. */
export const BOUNDED_CLIPPING_VERSION = 3;

const TRIM_MARGIN_DEGREES = 0.01;

type GeometryMessage = Float64Array<ArrayBuffer> | { geometry: MultiPolygon };

// Preserve polygon and ring boundaries and transfer the buffer by ownership.
// Unexpected inputs still go to the clipper for its usual validation.
function packGeometry(geometry: MultiPolygon): GeometryMessage {
	if (!Array.isArray(geometry)) return { geometry };
	let length = 1;
	for (const polygon of geometry) {
		if (!Array.isArray(polygon)) return { geometry };
		length++;
		for (const ring of polygon) {
			if (!Array.isArray(ring)) return { geometry };
			length += 1 + ring.length * 2;
		}
	}
	const coordinates = new Float64Array(length);
	let cursor = 0;
	coordinates[cursor++] = geometry.length;
	for (const polygon of geometry) {
		coordinates[cursor++] = polygon.length;
		for (const ring of polygon) {
			coordinates[cursor++] = ring.length;
			for (const point of ring) {
				if (
					!Array.isArray(point) ||
					point.length !== 2 ||
					typeof point[0] !== "number" ||
					typeof point[1] !== "number"
				)
					return { geometry };
				coordinates[cursor++] = point[0];
				coordinates[cursor++] = point[1];
			}
		}
	}
	return coordinates;
}

function unpackGeometry(coordinates: GeometryMessage): MultiPolygon {
	if (!(coordinates instanceof Float64Array)) return coordinates.geometry;
	let cursor = 0;
	const polygons = coordinates[cursor++]!;
	const geometry = new Array<MultiPolygon[number]>(polygons);
	for (let polygonIndex = 0; polygonIndex < polygons; polygonIndex++) {
		const rings = coordinates[cursor++]!;
		const polygon = new Array<MultiPolygon[number][number]>(rings);
		for (let ringIndex = 0; ringIndex < rings; ringIndex++) {
			const points = coordinates[cursor++]!;
			const ring = new Array<MultiPolygon[number][number][number]>(
				points,
			);
			for (let pointIndex = 0; pointIndex < points; pointIndex++) {
				ring[pointIndex] = [
					coordinates[cursor++]!,
					coordinates[cursor++]!,
				];
			}
			polygon[ringIndex] = ring;
		}
		geometry[polygonIndex] = polygon;
	}
	return geometry;
}

// polygon-clipping can loop forever on near-coincident edges, and a loop in
// the calling thread cannot be interrupted. The clip runs in a worker instead;
// the caller blocks on a shared flag with a deadline, so the API stays
// synchronous and a runaway clip costs one worker rather than the build.
// Large geometries clipped many times, such as a constituency against each of
// its LSOAs, are registered once and named by reference rather than copied to
// the worker for every clip.
const WORKER = `
const { workerData } = require("node:worker_threads");
const polygonClipping = require(workerData.clipping);
const signal = new Int32Array(workerData.signal);
const registered = new Map();
const packGeometry = ${packGeometry.toString()};
const unpackGeometry = ${unpackGeometry.toString()};
const boundsOf = (polygon) => {
	const bounds = [Infinity, Infinity, -Infinity, -Infinity];
	for (const ring of polygon)
		for (const [x, y] of ring) {
			bounds[0] = Math.min(bounds[0], x);
			bounds[1] = Math.min(bounds[1], y);
			bounds[2] = Math.max(bounds[2], x);
			bounds[3] = Math.max(bounds[3], y);
		}
	return bounds;
};
// Sutherland-Hodgman against one edge of a box.
const clipRing = (ring, axis, boundary, keepBelow) => {
	const clipped = [];
	let previous = ring[ring.length - 1];
	let previousValue = previous[axis];
	let previousInside = keepBelow ? previousValue <= boundary : previousValue >= boundary;
	for (const point of ring) {
		const value = point[axis];
		const inside = keepBelow ? value <= boundary : value >= boundary;
		if (inside !== previousInside) {
			const share = (boundary - previousValue) / (value - previousValue);
			clipped.push([
				previous[0] + (point[0] - previous[0]) * share,
				previous[1] + (point[1] - previous[1]) * share,
			]);
		}
		if (inside) clipped.push(point);
		previous = point;
		previousValue = value;
		previousInside = inside;
	}
	return clipped;
};
// The part of a polygon within a box, or undefined when its outer ring
// misses it. A trimmed ring can run back along a box edge, enclosing nothing.
const trimPolygon = (polygon, [west, south, east, north]) => {
	const trimRing = (ring) => {
		let current = ring;
		if (current.length) current = clipRing(current, 0, west, false);
		if (current.length) current = clipRing(current, 0, east, true);
		if (current.length) current = clipRing(current, 1, south, false);
		if (current.length) current = clipRing(current, 1, north, true);
		return current;
	};
	if (!polygon.length) return undefined;
	const outer = trimRing(polygon[0]);
	if (outer.length < 3) return undefined;
	const rings = [outer];
	for (let i = 1; i < polygon.length; i += 1) {
		const hole = trimRing(polygon[i]);
		if (hole.length >= 3) rings.push(hole);
	}
	return rings;
};
// Wider than any generalised boundary's edges, so no edge that bounds the
// result is cut where an operand is trimmed.
const TRIM_MARGIN_DEGREES = ${TRIM_MARGIN_DEGREES};
// The part of a multipolygon within a box, given each polygon's envelope,
// or the multipolygon itself when it lies wholly inside.
const trimTo = (geometry, envelopes, [west, south, east, north]) => {
	const box = [
		west - TRIM_MARGIN_DEGREES,
		south - TRIM_MARGIN_DEGREES,
		east + TRIM_MARGIN_DEGREES,
		north + TRIM_MARGIN_DEGREES,
	];
	const nearby = [];
	let trimmed = false;
	geometry.forEach((polygon, index) => {
		const envelope = envelopes[index];
		if (envelope[0] > east || envelope[2] < west ||
			envelope[1] > north || envelope[3] < south) {
			trimmed = true;
			return;
		}
		if (envelope[0] >= box[0] && envelope[1] >= box[1] &&
			envelope[2] <= box[2] && envelope[3] <= box[3]) {
			nearby.push(polygon);
			return;
		}
		trimmed = true;
		const part = trimPolygon(polygon, box);
		if (part) nearby.push(part);
	});
	return trimmed ? nearby : geometry;
};
// Only the part of a registered operand near the first operand can change
// an intersection or difference, so the rest is trimmed away first: a small
// area is then compared with a few kilometres of a large one's border, not
// with its whole outline.
const resolve = (operand, bounds) => {
	if (typeof operand !== "string") return operand;
	const entry = registered.get(operand);
	const { geometry } = entry;
	if (!bounds) return geometry;
	return trimTo(geometry, entry.envelopes ??= geometry.map(boundsOf), bounds);
};
const envelopeOf = (envelopes) => {
	const bounds = [Infinity, Infinity, -Infinity, -Infinity];
	for (const box of envelopes) {
		bounds[0] = Math.min(bounds[0], box[0]);
		bounds[1] = Math.min(bounds[1], box[1]);
		bounds[2] = Math.max(bounds[2], box[2]);
		bounds[3] = Math.max(bounds[3], box[3]);
	}
	return bounds;
};
// Two areas meet only within both envelopes, so an intersection trims each
// to that shared box first: neighbours are compared along their shared
// border rather than in full.
const trimBoth = (left, right) => {
	const leftEnvelopes = left.map(boundsOf);
	const rightEnvelopes = right.map(boundsOf);
	const [leftWest, leftSouth, leftEast, leftNorth] = envelopeOf(leftEnvelopes);
	const [rightWest, rightSouth, rightEast, rightNorth] = envelopeOf(rightEnvelopes);
	const shared = [
		Math.max(leftWest, rightWest),
		Math.max(leftSouth, rightSouth),
		Math.min(leftEast, rightEast),
		Math.min(leftNorth, rightNorth),
	];
	if (shared[0] > shared[2] || shared[1] > shared[3]) return undefined;
	return [trimTo(left, leftEnvelopes, shared), trimTo(right, rightEnvelopes, shared)];
};
const clip = (operation, first, second, bounds) => {
	const left = resolve(first);
	const right = resolve(second, bounds);
	try {
		if (operation !== "intersection")
			return polygonClipping[operation](left, right);
		const trimmed = trimBoth(left, right);
		return trimmed ? polygonClipping.intersection(...trimmed) : [];
	} catch (error) {
		if (error.code === "POLYGON_CLIPPING_SWEEP_CYCLE") throw error;
		const full = resolve(second);
		if (operation !== "intersection" && right === full) throw error;
		return polygonClipping[operation](left, full);
	}
};
workerData.port.on("message", ({ register, requestId, operation, first, second, bounds }) => {
	if (register) {
		const { id, geometry } = register;
		registered.set(id, { geometry: unpackGeometry(geometry) });
		return;
	}
	let result;
	try {
		const left = typeof first === "string" ? first : unpackGeometry(first);
		const right = typeof second === "string" ? second : unpackGeometry(second);
		result = {
			geometry: packGeometry(clip(operation, left, right, bounds)),
		};
	} catch (error) {
		// polygon-clipping numbers segments from a counter shared by every
		// clip in this worker, so the number depends on what ran before.
		const message = error instanceof Error ? error.message : String(error);
		result = error.code === "POLYGON_CLIPPING_SWEEP_CYCLE"
			? { stalled: true }
			: { error: message.replace(/segment #[0-9]+ /g, "segment ") };
	}
	workerData.port.postMessage(
		{ requestId, ...result },
		result.geometry instanceof Float64Array ? [result.geometry.buffer] : [],
	);
	Atomics.add(signal, 0, 1);
	Atomics.notify(signal, 0);
});
`;

const bundledClipping = join(import.meta.dirname, "polygon-clipping.cjs");
const CLIPPING_MODULE = existsSync(bundledClipping)
	? bundledClipping
	: createRequire(import.meta.url).resolve("polygon-clipping");

export type ClippingOperation = "intersection" | "xor" | "difference" | "union";

/** A geometry, or the id of one registered with the clipper. */
export type ClipOperand = MultiPolygon | string;

export type BoundedClip =
	| { status: "clipped"; geometry: MultiPolygon }
	| { status: "failed"; reason: string };

/** One clip a task asks for. */
export type ClipRequest = {
	operation: ClippingOperation;
	first: ClipOperand;
	second: ClipOperand;
	/** For intersection and difference, the envelope of the entire first operand. */
	firstBounds?: GeometryBounds;
	/** How long this clip may run, in place of the clipper's own timeout. */
	timeoutMs?: number;
};

/**
 * Work that clips: it yields each clip it needs and is resumed with the
 * result. Written so, one task's clips can run while another's do, and a
 * caller that only has one clipper can still drive it step by step.
 */
export type ClipTask<Result> = Generator<ClipRequest, Result, BoundedClip>;

/** Ask for one clip inside a task: `const result = yield* clipStep(...)`. */
export function* clipStep(
	operation: ClippingOperation,
	first: ClipOperand,
	second: ClipOperand,
	firstBounds?: GeometryBounds,
): Generator<ClipRequest, BoundedClip, BoundedClip> {
	return yield { operation, first, second, firstBounds };
}

type Slot = {
	worker?: Worker;
	port?: MessagePort;
	/** Registered geometries this slot's worker has been given. */
	sent: Set<string>;
	busy?: {
		task: ClipTask<unknown>;
		index: number;
		requestId: number;
		timeoutMs: number;
		deadline: number;
	};
};

export class BoundedClipper {
	private readonly slots: Slot[];
	// Every worker raises this as it answers; the caller sleeps on it.
	private readonly signal = new Int32Array(new SharedArrayBuffer(4));
	// Kept here too, so a worker replaced after a timeout can be given them.
	private readonly registered = new Map<string, MultiPolygon>();
	private nextRequestId = 0;

	private readonly timeoutMs: number;
	/**
	 * `threads` workers clip at once when work is run as tasks; each is
	 * started only when first needed.
	 */
	constructor(timeoutMs: number, threads = 1) {
		this.timeoutMs = timeoutMs;
		this.slots = Array.from({ length: Math.max(1, threads) }, () => ({
			sent: new Set<string>(),
		}));
	}

	get threads() {
		return this.slots.length;
	}

	/** Keep a geometry in the worker, to be named by `id` in later clips. */
	register(id: string, geometry: MultiPolygon) {
		this.registered.set(id, geometry);
		for (const slot of this.slots) slot.sent.delete(id);
	}

	private start(slot: Slot) {
		const { port1, port2 } = new MessageChannel();
		slot.worker = new Worker(WORKER, {
			eval: true,
			workerData: {
				clipping: CLIPPING_MODULE,
				signal: this.signal.buffer,
				port: port2,
			},
			transferList: [port2],
		});
		slot.worker.unref();
		slot.port = port1;
	}

	private stop(slot: Slot) {
		void slot.worker?.terminate();
		slot.port?.close();
		slot.worker = undefined;
		slot.port = undefined;
		slot.sent.clear();
	}

	/**
	 * Send a clip to a slot's worker, or answer it at once when it names a
	 * geometry that was never registered.
	 */
	private send(slot: Slot, request: ClipRequest): BoundedClip | number {
		const { operation, first, second, firstBounds } = request;
		const operands = [first, second];
		for (const operand of operands)
			if (typeof operand === "string" && !this.registered.has(operand))
				return {
					status: "failed",
					reason: `No geometry is registered as ${operand}.`,
				};
		if (!slot.worker) this.start(slot);
		// Many registered areas never need clipping. Send each only when a
		// request uses it, including after a worker restart.
		for (const operand of operands) {
			if (typeof operand !== "string" || slot.sent.has(operand)) continue;
			const geometry = packGeometry(this.registered.get(operand)!);
			slot.port!.postMessage(
				{ register: { id: operand, geometry } },
				geometry instanceof Float64Array ? [geometry.buffer] : [],
			);
			slot.sent.add(operand);
		}
		const requestId = ++this.nextRequestId;
		const packedFirst =
			typeof first === "string" ? first : packGeometry(first);
		const packedSecond =
			typeof second === "string" ? second : packGeometry(second);
		const transfer: ArrayBuffer[] = [];
		if (packedFirst instanceof Float64Array)
			transfer.push(packedFirst.buffer);
		if (packedSecond instanceof Float64Array)
			transfer.push(packedSecond.buffer);
		slot.port!.postMessage(
			{
				requestId,
				operation,
				first: packedFirst,
				second: packedSecond,
				bounds:
					operation === "intersection" || operation === "difference"
						? firstBounds
						: undefined,
			},
			transfer,
		);
		return requestId;
	}

	/**
	 * Run tasks with up to `threads` clipping at once, and hand each result
	 * to `consume` in the order the tasks came: the same calls, in the same
	 * order, a loop running them one after another would make.
	 */
	run<Result>(
		tasks: Iterable<ClipTask<Result>>,
		consume: (result: Result, index: number) => void,
	) {
		const iterator = tasks[Symbol.iterator]();
		let exhausted = false;
		let started = 0;
		let consumed = 0;
		const finished = new Map<number, Result>();
		const release = () => {
			while (finished.has(consumed)) {
				const result = finished.get(consumed)!;
				finished.delete(consumed);
				consume(result, consumed++);
			}
		};
		// Step a task on with a clip's result until it needs a worker or ends.
		const advance = (
			slot: Slot,
			task: ClipTask<Result>,
			index: number,
			step: IteratorResult<ClipRequest, Result>,
		) => {
			for (;;) {
				if (step.done) {
					finished.set(index, step.value);
					return;
				}
				const sent = this.send(slot, step.value);
				if (typeof sent !== "number") {
					step = task.next(sent);
					continue;
				}
				const timeoutMs = step.value.timeoutMs ?? this.timeoutMs;
				slot.busy = {
					task: task as ClipTask<unknown>,
					index,
					requestId: sent,
					timeoutMs,
					deadline: performance.now() + timeoutMs,
				};
				return;
			}
		};
		try {
			for (;;) {
				for (const slot of this.slots) {
					while (!slot.busy && !exhausted) {
						const next = iterator.next();
						if (next.done) {
							exhausted = true;
							break;
						}
						const index = started++;
						advance(slot, next.value, index, next.value.next());
					}
				}
				release();
				if (this.slots.every((slot) => !slot.busy)) {
					if (exhausted) return;
					continue;
				}
				// A raised flag is only a hint, and a worker raises it after
				// it has posted: read it before looking, so a reply landing
				// between the look and the wait makes the wait return at once.
				const seen = Atomics.load(this.signal, 0);
				let progressed = false;
				let soonest = Infinity;
				for (const slot of this.slots) {
					const busy = slot.busy;
					if (!busy) continue;
					let answer: BoundedClip | undefined;
					let stalled = false;
					let received;
					while (
						!answer &&
						(received = receiveMessageOnPort(slot.port!)?.message)
					) {
						const response = received as { requestId: number } & (
							| { geometry: GeometryMessage }
							| { error: string }
							| { stalled: true }
						);
						if (response.requestId !== busy.requestId) continue;
						if ("stalled" in response) {
							stalled = true;
							break;
						}
						answer =
							"error" in response
								? { status: "failed", reason: response.error }
								: {
										status: "clipped",
										geometry: unpackGeometry(
											response.geometry,
										),
									};
					}
					if (
						stalled ||
						(!answer && performance.now() >= busy.deadline)
					) {
						// The worker has already unwound the operation when it reports a cycle.
						if (!stalled) this.stop(slot);
						answer = {
							status: "failed",
							reason: `Clipping did not finish within ${busy.timeoutMs} ms.`,
						};
					}
					if (!answer) {
						soonest = Math.min(soonest, busy.deadline);
						continue;
					}
					progressed = true;
					slot.busy = undefined;
					const task = busy.task as ClipTask<Result>;
					advance(slot, task, busy.index, task.next(answer));
				}
				if (!progressed)
					Atomics.wait(
						this.signal,
						0,
						seen,
						Math.max(0, soonest - performance.now()),
					);
			}
		} catch (error) {
			// A task that threw leaves the others mid-clip; their workers
			// would answer requests nobody reads.
			for (const slot of this.slots)
				if (slot.busy) {
					slot.busy = undefined;
					this.stop(slot);
				}
			throw error;
		}
	}

	/** One clip, waited for. */
	clip(
		operation: ClippingOperation,
		first: ClipOperand,
		second: ClipOperand,
		/** For intersection and difference, the envelope of the entire first operand. */
		firstBounds?: GeometryBounds,
	): BoundedClip {
		let result: BoundedClip | undefined;
		this.run([clipStep(operation, first, second, firstBounds)], (clip) => {
			result = clip;
		});
		return result!;
	}

	close() {
		for (const slot of this.slots) {
			slot.busy = undefined;
			this.stop(slot);
		}
	}
}
