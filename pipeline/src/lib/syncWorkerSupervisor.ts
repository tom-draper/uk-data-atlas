import { Worker, workerData, type MessagePort } from "node:worker_threads";

/**
 * Starts a `SyncWorkerPool`'s workers and watches them. The pool's own thread
 * blocks in `Atomics.wait` while it waits for results, so it never sees a
 * worker's `error` or `exit` event; this thread does, and reports the first
 * worker that stops through shared memory, waking the pool as a finished job
 * would.
 */

export interface SupervisorData {
	module: string;
	ports: MessagePort[];
	signal: SharedArrayBuffer;
	/** Slot 0 is the length of the UTF-8 message that follows from byte 4. */
	failure: SharedArrayBuffer;
	options: unknown;
}

const data = workerData as SupervisorData;
const signal = new Int32Array(data.signal);
const failureLength = new Int32Array(data.failure, 0, 1);
const failureText = new Uint8Array(data.failure, 4);

const report = (message: string) => {
	if (Atomics.load(failureLength, 0) !== 0) return;
	const bytes = new TextEncoder()
		.encode(message)
		.slice(0, failureText.length);
	failureText.set(bytes);
	Atomics.store(failureLength, 0, bytes.length);
	Atomics.add(signal, 0, 1);
	Atomics.notify(signal, 0);
};

for (const [index, port] of data.ports.entries()) {
	const worker = new Worker(new URL(data.module), {
		workerData: { port, signal: data.signal, options: data.options },
		transferList: [port],
	});
	worker.on("error", (error) =>
		report(
			`Worker ${index + 1} failed: ${
				error instanceof Error ? error.message : String(error)
			}`,
		),
	);
	worker.on("exit", (code) =>
		report(`Worker ${index + 1} stopped with exit code ${code}.`),
	);
}
