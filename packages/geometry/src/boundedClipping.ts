import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	MessageChannel,
	receiveMessageOnPort,
	Worker,
	type MessagePort,
} from "node:worker_threads";
import type { MultiPolygon } from "@uk-data-atlas/geography";
import {
	type ClippingOperation,
	packGeometry,
	unpackGeometry,
} from "@uk-data-atlas/clipping";
import type { GeometryBounds } from "@uk-data-atlas/geography";
import type { ClipMessage, ClipReply } from "./clipWorker.ts";

/** Included in artifact provenance so results from older protocols are rebuilt. */
export const BOUNDED_CLIPPING_VERSION = 3;

// A clip can loop forever on near-coincident edges, and a loop in the calling
// thread cannot be interrupted. The clip runs in a worker instead; the caller
// blocks on a shared flag with a deadline, so the API stays synchronous and a
// runaway clip costs one worker rather than the build. Large geometries
// clipped many times, such as a constituency against each of its LSOAs, are
// registered once and named by reference rather than copied for every clip.
const bundledWorker = join(import.meta.dirname, "clip-worker.mjs");
const WORKER = existsSync(bundledWorker)
	? bundledWorker
	: join(import.meta.dirname, "clipWorker.ts");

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

// Every worker raises this as it answers; the caller sleeps on it.
const signal = new Int32Array(new SharedArrayBuffer(4));
let nextRequestId = 0;

type RunningWorker = { worker: Worker; port: MessagePort };

// Workers a closed clipper leaves are taken up by the next, as a build opens
// and closes a clipper for each crosswalk.
const idle: RunningWorker[] = [];

const startWorker = (): RunningWorker => {
	const { port1, port2 } = new MessageChannel();
	const worker = new Worker(WORKER, {
		workerData: { signal: signal.buffer, port: port2 },
		transferList: [port2],
	});
	worker.unref();
	return { worker, port: port1 };
};

type Slot = {
	running?: RunningWorker;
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
	// Kept here too, so a worker replaced after a timeout can be given them.
	private readonly registered = new Map<
		string,
		{ geometry: MultiPolygon; packed?: Float64Array<SharedArrayBuffer> }
	>();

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
		this.registered.set(id, { geometry });
		for (const slot of this.slots) slot.sent.delete(id);
	}

	/** A registered geometry packed once, for every worker to read. */
	private packed(id: string) {
		const entry = this.registered.get(id)!;
		if (!entry.packed) {
			const packed = packGeometry(entry.geometry);
			entry.packed = new Float64Array(
				new SharedArrayBuffer(packed.byteLength),
			);
			entry.packed.set(packed);
		}
		return entry.packed;
	}

	/** Take a worker away for good: mid-clip, perhaps for ever, or swollen. */
	private stop(slot: Slot) {
		void slot.running?.worker.terminate();
		slot.running?.port.close();
		slot.running = undefined;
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
		const { port } = (slot.running ??= idle.pop() ?? startWorker());
		const post = (message: ClipMessage, transfer: ArrayBuffer[] = []) =>
			port.postMessage(message, transfer);
		// Many registered areas never need clipping. Send each only when a
		// request uses it, including after a worker restart.
		for (const operand of operands) {
			if (typeof operand !== "string" || slot.sent.has(operand)) continue;
			post({
				register: { id: operand, geometry: this.packed(operand) },
			});
			slot.sent.add(operand);
		}
		const requestId = ++nextRequestId;
		const transfer: ArrayBuffer[] = [];
		const message = (operand: ClipOperand) => {
			if (typeof operand === "string") return operand;
			const packed = packGeometry(operand);
			transfer.push(packed.buffer);
			return packed;
		};
		let packedFirst;
		let packedSecond;
		try {
			packedFirst = message(first);
			packedSecond = message(second);
		} catch (error) {
			return {
				status: "failed",
				reason: error instanceof Error ? error.message : String(error),
			};
		}
		post(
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
				const seen = Atomics.load(signal, 0);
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
						(received = receiveMessageOnPort(
							slot.running!.port,
						)?.message)
					) {
						const response = received as ClipReply;
						if (response.requestId !== busy.requestId) continue;
						// Its answer is here, so the worker can go.
						if (response.swollen) this.stop(slot);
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
						signal,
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
			if (slot.busy) {
				slot.busy = undefined;
				this.stop(slot);
			}
			if (!slot.running) continue;
			slot.running.port.postMessage({
				forget: true,
			} satisfies ClipMessage);
			idle.push(slot.running);
			slot.running = undefined;
			slot.sent.clear();
		}
	}
}
