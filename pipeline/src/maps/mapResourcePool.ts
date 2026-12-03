import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { BoundaryReleaseSummary } from "./compileMapResource.ts";
import type { MapResourceDescriptor } from "@uk-data-atlas/geometry/tiles";

export type Unavailable = {
	geography: string;
	boundaryRelease: string;
	reason: string;
	features?: MapResourceDescriptor["features"];
};
export type Job = {
	root: string;
	release: BoundaryReleaseSummary;
	areasPath: string;
	artifact: string;
	path: string;
	/** The memory reserved for compiling it, from {@link mapResourceJobMemoryMb}. */
	memoryMb: number;
};
export type Result =
	{ descriptor: MapResourceDescriptor } | { unavailable: Unavailable };

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

/**
 * The memory a release's worker is reserved, from the size of its compiled
 * geometry. Measured peaks are about 120 MB per MB of stored geometry above
 * a fixed cost, so most releases need well under 1 GiB and several can be
 * tiled at once.
 */
export const mapResourceJobMemoryMb = (geometryBytes: number) =>
	Math.round(
		Math.min(4096, Math.max(640, 384 + (120 * geometryBytes) / MIB)),
	);

export function mapResourceConcurrency(
	available = process.availableMemory(),
	cpus = availableParallelism(),
	override = Number(process.env.ATLAS_MAP_RESOURCE_JOBS),
) {
	if (Number.isInteger(override) && override > 0) return override;
	return Math.max(
		1,
		Math.min(4, cpus - 1, Math.floor((available - 2 * GIB) / (2 * GIB))),
	);
}

export function mapResourceMemoryBudget(
	available = process.availableMemory(),
	override = Number(process.env.ATLAS_MAP_RESOURCE_JOBS),
	reservedMb = Number(process.env.ATLAS_MAP_RESOURCE_MEMORY_MB),
) {
	// Leave 1 GiB of the stage reservation for its parent thread and overhead.
	if (Number.isFinite(reservedMb) && reservedMb > 0)
		return Math.max(4 * GIB, (reservedMb - 1024) * 1024 ** 2);
	if (Number.isInteger(override) && override > 0) return Infinity;
	return Math.max(4 * GIB, available - 2 * GIB);
}

export async function runMapResourceJobs(
	jobs: Job[],
	size: number,
	workerUrl = new URL("./mapResourceWorker.ts", import.meta.url),
	onResult: (index: number, result: Result) => void = () => {},
	budget = Infinity,
): Promise<Result[]> {
	if (!jobs.length) return [];
	const results: Result[] = new Array(jobs.length);
	const active = new Map<Worker, number>();
	const remaining = new Set(jobs.map((_, i) => i));
	// Leave room for buffers and other native allocations outside the heap.
	const workerHeapMb = budget <= 4 * GIB ? 2048 : 3072;
	let activeMemory = 0;
	const reserved = (index: number) => jobs[index]!.memoryMb * MIB;
	let completed = 0;
	let settled = false;
	try {
		await new Promise<void>((resolve, reject) => {
			const fail = (index: number | undefined, error: unknown) => {
				if (settled) return;
				settled = true;
				const release =
					index === undefined
						? "unknown release"
						: `${jobs[index]!.release.geography}/${jobs[index]!.release.id}`;
				reject(
					new Error(
						`Map resource ${release} worker failed: ${String(error)}`,
					),
				);
			};
			const dispatch = () => {
				while (!settled && active.size < size && remaining.size) {
					// The largest release that fits goes first, so the long
					// ones are not left to run alone at the end. One larger
					// than the whole budget runs once nothing else is.
					const pending = [...remaining].sort(
						(a, b) => reserved(b) - reserved(a) || a - b,
					);
					const index =
						pending.find(
							(i) => activeMemory + reserved(i) <= budget,
						) ?? (active.size ? undefined : pending[0]);
					if (index === undefined) return;
					remaining.delete(index);
					// A release can leave a large geometry heap behind. Start
					// each job with a fresh isolate and release it before
					// admitting another job into the same memory budget.
					const worker = new Worker(workerUrl, {
						resourceLimits: {
							maxOldGenerationSizeMb: workerHeapMb,
						},
					});
					active.set(worker, index);
					activeMemory += reserved(index);
					const earlyExit = (code: number) =>
						fail(index, `stopped early (${code})`);
					worker.once("error", (error) => fail(index, error));
					worker.once("exit", earlyExit);
					worker.once(
						"message",
						async (
							message: {
								index: number;
								error?: string;
							} & Partial<Result>,
						) => {
							if (settled) return;
							if (index !== message.index)
								return fail(index, "invalid worker response");
							if (message.error)
								return fail(index, message.error);
							if (
								!("descriptor" in message) &&
								!("unavailable" in message)
							)
								return fail(index, "missing worker result");
							try {
								worker.off("exit", earlyExit);
								await worker.terminate();
								if (settled) return;
								results[index] = message as Result;
								onResult(index, results[index]!);
								active.delete(worker);
								activeMemory -= reserved(index);
								if (++completed === jobs.length) {
									settled = true;
									resolve();
								} else dispatch();
							} catch (error) {
								fail(index, error);
							}
						},
					);
					worker.postMessage({ index, ...jobs[index] });
				}
			};
			dispatch();
		});
		return results;
	} finally {
		settled = true;
		await Promise.all(
			[...active.keys()].map((worker) => worker.terminate()),
		);
	}
}
