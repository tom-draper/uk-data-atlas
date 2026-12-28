import {
	type Box,
	ClippingError,
	type ClippingOperation,
	clipPacked,
	envelopeOf,
	kernelBytes,
	type Outline,
	outlineOf,
	type PackedGeometry,
	sharedBox,
	trimTo,
} from "@uk-data-atlas/clipping";
import { type MessagePort, workerData } from "node:worker_threads";

/** A packed geometry, or the id of a registered one. */
type Operand = Float64Array | string;

export type ClipMessage =
	| { register: { id: string; geometry: Float64Array } }
	| { forget: true }
	| {
			requestId: number;
			operation: ClippingOperation;
			first: Operand;
			second: Operand;
			bounds?: Box;
	  };

export type ClipReply = {
	requestId: number;
	/** The worker holds more memory than is worth keeping. */
	swollen?: boolean;
} & ({ geometry: PackedGeometry } | { error: string } | { stalled: true });

const { port, signal: signalBuffer } = workerData as {
	port: MessagePort;
	signal: SharedArrayBuffer;
};
const signal = new Int32Array(signalBuffer);
const registered = new Map<string, Outline>();

const outline = (operand: Operand) =>
	typeof operand === "string" ? registered.get(operand)! : outlineOf(operand);

// Few clips need more, and a worker is quick to replace.
const RETAINED_BYTES = 64 * 1024 * 1024;

const EMPTY = Float64Array.of(0);

// Two areas meet only within both envelopes, so an intersection trims each
// to that shared box first: neighbours are compared along their shared
// border rather than in full.
const intersectTrimmed = (left: Outline, right: Outline) => {
	const shared = sharedBox(envelopeOf(left), envelopeOf(right));
	return shared
		? clipPacked(
				"intersection",
				trimTo(left, shared) ?? left.packed,
				trimTo(right, shared) ?? right.packed,
			)
		: EMPTY;
};

const isStalled = (error: unknown) =>
	error instanceof ClippingError &&
	error.code === "POLYGON_CLIPPING_SWEEP_CYCLE";

const clip = (
	operation: ClippingOperation,
	first: Operand,
	second: Operand,
	bounds: Box | undefined,
) => {
	const left = outline(first);
	const full = outline(second);
	// Only the part of a registered operand near the first can change an
	// intersection or difference, so the rest is trimmed away: a small area
	// is then compared with a few kilometres of a large one's border.
	const near =
		bounds && typeof second === "string" ? trimTo(full, bounds) : undefined;
	try {
		if (operation === "intersection")
			return intersectTrimmed(left, near ? outlineOf(near) : full);
		return clipPacked(operation, left.packed, near ?? full.packed);
	} catch (error) {
		if (isStalled(error)) throw error;
		if (operation !== "intersection" && !near) throw error;
		return clipPacked(operation, left.packed, full.packed);
	}
};

port.on("message", (message: ClipMessage) => {
	if ("forget" in message) {
		registered.clear();
		return;
	}
	if ("register" in message) {
		const { id, geometry } = message.register;
		registered.set(id, outlineOf(geometry));
		return;
	}
	const { requestId, operation, first, second, bounds } = message;
	let reply: ClipReply;
	const transfer: ArrayBuffer[] = [];
	try {
		const geometry = clip(operation, first, second, bounds);
		reply = { requestId, geometry };
		if (geometry !== EMPTY) transfer.push(geometry.buffer);
	} catch (error) {
		reply = isStalled(error)
			? { requestId, stalled: true }
			: {
					requestId,
					error:
						error instanceof Error ? error.message : String(error),
				};
	}
	if (kernelBytes() > RETAINED_BYTES) reply.swollen = true;
	port.postMessage(reply, transfer);
	Atomics.add(signal, 0, 1);
	Atomics.notify(signal, 0);
});
