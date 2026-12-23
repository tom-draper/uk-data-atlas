import cluster, { type Worker } from "node:cluster";
import type { BuildSlot } from "./downloadBuilder";

/**
 * One download build at a time across the cluster. Each worker already queues
 * its own builds; this stops two workers needing a build's heap at once. The
 * primary holds the slot, so a worker that dies gives it back.
 */
const typeOf = (value: unknown) =>
	typeof value === "object" && value !== null && "type" in value
		? value.type
		: undefined;

export const installPrimaryBuildSlot = () => {
	const queue: Worker[] = [];
	const grant = () => {
		const next = queue[0];
		if (!next) return;
		if (next.isConnected())
			next.send({ type: "build-slot.granted" }, (error: Error | null) => {
				if (error) leave(next);
			});
		else leave(next);
	};
	/** Take a worker out of the queue, passing the slot on if it held it. */
	const leave = (worker: Worker) => {
		const position = queue.indexOf(worker);
		if (position === -1) return;
		queue.splice(position, 1);
		if (position === 0) grant();
	};
	const onMessage = (worker: Worker, message: unknown) => {
		if (typeOf(message) === "build-slot.request") {
			queue.push(worker);
			if (queue.length === 1) grant();
		} else if (typeOf(message) === "build-slot.release") leave(worker);
	};
	cluster.on("message", onMessage);
	cluster.on("disconnect", leave);
	return () => {
		cluster.off("message", onMessage);
		cluster.off("disconnect", leave);
	};
};

/** The worker's side. Its builds are queued, so it asks for one slot at a time. */
export const createWorkerBuildSlot = (): BuildSlot => () =>
	new Promise((resolve, reject) => {
		const settle = () => {
			process.off("message", onMessage);
			process.off("disconnect", onDisconnect);
		};
		const onMessage = (message: unknown) => {
			if (typeOf(message) !== "build-slot.granted") return;
			settle();
			resolve(() => {
				if (process.connected)
					process.send?.({ type: "build-slot.release" });
			});
		};
		const onDisconnect = () => {
			settle();
			reject(new Error("The API's primary process has gone."));
		};
		process.on("message", onMessage);
		process.on("disconnect", onDisconnect);
		process.send?.({ type: "build-slot.request" });
	});
