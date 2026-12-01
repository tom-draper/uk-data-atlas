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
const clipRing = (ring, inside, crossing) => {
	const clipped = [];
	for (let index = 0; index < ring.length; index += 1) {
		const point = ring[index];
		const previous = ring[(index + ring.length - 1) % ring.length];
		if (inside(point)) {
			if (!inside(previous)) clipped.push(crossing(previous, point));
			clipped.push(point);
		} else if (inside(previous)) clipped.push(crossing(previous, point));
	}
	return clipped;
};
const at = (from, to, share) => [
	from[0] + (to[0] - from[0]) * share,
	from[1] + (to[1] - from[1]) * share,
];
// The part of a polygon within a box, or undefined when its outer ring
// misses it. A trimmed ring may run back along the box's edge, which the
// clipper reads as enclosing nothing.
const trimPolygon = (polygon, [west, south, east, north]) => {
	const edges = [
		[([x]) => x >= west, (a, b) => at(a, b, (west - a[0]) / (b[0] - a[0]))],
		[([x]) => x <= east, (a, b) => at(a, b, (east - a[0]) / (b[0] - a[0]))],
		[([, y]) => y >= south, (a, b) => at(a, b, (south - a[1]) / (b[1] - a[1]))],
		[([, y]) => y <= north, (a, b) => at(a, b, (north - a[1]) / (b[1] - a[1]))],
	];
	const trimRing = (ring) => {
		let current = ring;
		for (const [inside, crossing] of edges) {
			if (current.length === 0) break;
			current = clipRing(current, inside, crossing);
		}
		return current;
	};
	const [outer, ...holes] = polygon.map(trimRing);
	if (!outer || outer.length < 3) return undefined;
	return [outer, ...holes.filter((hole) => hole.length >= 3)];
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
		const full = resolve(second);
		if (operation !== "intersection" && right === full) throw error;
		return polygonClipping[operation](left, full);
	}
};
workerData.port.on("message", ({ register, requestId, operation, first, second, bounds }) => {
	if (register) {
		const { id, geometry } = register;
		registered.set(id, { geometry });
		return;
	}
	let result;
	try {
		result = {
			geometry: clip(operation, first, second, bounds),
		};
	} catch (error) {
		result = { error: error instanceof Error ? error.message : String(error) };
	}
	workerData.port.postMessage({ requestId, ...result });
	Atomics.store(signal, 0, 1);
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

export class BoundedClipper {
	private worker?: Worker;
	private port?: MessagePort;
	private readonly signal = new Int32Array(new SharedArrayBuffer(4));
	// Kept here too, so a worker replaced after a timeout can be given them.
	private readonly registered = new Map<string, MultiPolygon>();
	private readonly sent = new Set<string>();
	private nextRequestId = 0;

	private readonly timeoutMs: number;
	constructor(timeoutMs: number) {
		this.timeoutMs = timeoutMs;
	}

	/** Keep a geometry in the worker, to be named by `id` in later clips. */
	register(id: string, geometry: MultiPolygon) {
		this.registered.set(id, geometry);
		this.sent.delete(id);
	}

	private start() {
		const { port1, port2 } = new MessageChannel();
		this.worker = new Worker(WORKER, {
			eval: true,
			workerData: {
				clipping: CLIPPING_MODULE,
				signal: this.signal.buffer,
				port: port2,
			},
			transferList: [port2],
		});
		this.worker.unref();
		this.port = port1;
	}

	clip(
		operation: ClippingOperation,
		first: ClipOperand,
		second: ClipOperand,
		/** For intersection and difference, the envelope of the entire first operand. */
		firstBounds?: GeometryBounds,
	): BoundedClip {
		const operands = [first, second];
		for (const operand of operands)
			if (typeof operand === "string" && !this.registered.has(operand))
				return {
					status: "failed",
					reason: `No geometry is registered as ${operand}.`,
				};
		if (!this.worker) this.start();
		// Many registered areas never need clipping. Send each only when a
		// request uses it, including after a worker restart.
		for (const operand of operands) {
			if (typeof operand !== "string" || this.sent.has(operand)) continue;
			this.port!.postMessage({
				register: {
					id: operand,
					geometry: this.registered.get(operand)!,
				},
			});
			this.sent.add(operand);
		}
		const requestId = ++this.nextRequestId;
		const deadline = performance.now() + this.timeoutMs;
		this.port!.postMessage({
			requestId,
			operation,
			first,
			second,
			bounds:
				operation === "intersection" || operation === "difference"
					? firstBounds
					: undefined,
		});
		for (;;) {
			// A notification is only a hint: the preceding request can notify
			// after its response was already read. Reset before checking the
			// queue so a response arriving between the check and wait wakes us.
			Atomics.store(this.signal, 0, 0);
			let received;
			while ((received = receiveMessageOnPort(this.port!)?.message)) {
				const response = received as { requestId: number } & (
					{ geometry: MultiPolygon } | { error: string }
				);
				if (response.requestId !== requestId) continue;
				return "error" in response
					? { status: "failed", reason: response.error }
					: { status: "clipped", geometry: response.geometry };
			}
			const remaining = deadline - performance.now();
			if (remaining <= 0) {
				this.close();
				return {
					status: "failed",
					reason: `Clipping did not finish within ${this.timeoutMs} ms.`,
				};
			}
			Atomics.wait(this.signal, 0, 0, remaining);
		}
	}

	close() {
		void this.worker?.terminate();
		this.port?.close();
		this.worker = undefined;
		this.port = undefined;
		this.sent.clear();
	}
}
