import { availableParallelism } from "node:os";

/**
 * How many threads one crosswalk compilation clips with: `CLIP_THREADS` when
 * set, else one per CPU. The caller only waits while they clip, and a
 * parent running several compilations at once sets `CLIP_THREADS` for each
 * so together they fill the CPUs rather than oversubscribe them.
 */
export const clipThreads = () => {
	const requested = Number(process.env.CLIP_THREADS);
	return Number.isInteger(requested) && requested > 0
		? requested
		: availableParallelism();
};
