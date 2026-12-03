import { NEEDS_FULL_RUN } from "./scheduler.mjs";
import { expectedStageMs } from "./expected-durations.mjs";
import { TRIAL_EXIT_CODE } from "../lib/trialRun.ts";
import { plural } from "./report.mjs";
import {
	formatCount,
	formatDuration,
} from "../../../packages/atlas-db/src/buildTiming.ts";

/** What the stages did this build, read once they have been settled and run. */
export function createRunState() {
	return {
		started: 0,
		estimated: 0,
		knownEstimates: 0,
		failed: false,
		failureStatus: null,
		undeclaredStages: [],
	};
}

/**
 * The two per-stage steps the scheduler calls. `settle` handles a stage that
 * needs no command (adopted, unchanged or only planned) and returns true when
 * the stage has to run. `run` runs its command and records it. Both note what
 * happened in `state`. `weightOf` is a stage's expected duration.
 *
 * @param {Record<string, any>} context
 */
export function createStageRunner({
	state,
	log,
	logError,
	execute,
	cache,
	adopt,
	plan,
	verbose,
	verifyOutputs,
	jobs,
	toRun,
	current,
	digests,
	dependencyDigests,
	reusableDigest,
	recordTiming,
	timings,
}) {
	const logCommand = (stage) => {
		log(`  Command: pnpm ${stage.args.join(" ")}`);
		log(`  Depends on: ${stage.dependencies.join(", ") || "none"}`);
	};
	const startedAtOf = new Map();
	// Stages whose trial run found work, so the full run is the same stage.
	const fullRuns = new Set();
	// Queue time comes from the previous schedule, not the stage's own work.
	const weightOf = (stage) => {
		if (!toRun.has(stage.name)) return 0;
		const last = cache?.lastTiming(stage.name);
		if (!last || last.failed) return expectedStageMs(stage.name);
		return last.totalMs - (last.queueMs ?? 0);
	};
	// Handles a stage that needs no command: adopted, unchanged or only
	// planned. Returns true when the stage has to run.
	const settle = (stage) => {
		const stageStartedAt = performance.now();
		startedAtOf.set(stage.name, stageStartedAt);
		const dependencies = dependencyDigests(stage);
		if (adopt) {
			if (stage.cacheable === false) {
				log(`${stage.name}: not cacheable, skipped`);
				if (!plan) recordTiming(stage.name, stageStartedAt, 0, true);
				return false;
			}
			if (plan) {
				log(`${stage.name}: would adopt existing outputs`);
				return false;
			}
			const adopted = cache.adopt(stage, dependencies);
			digests.set(stage.name, adopted.digest);
			log(
				`${stage.name}: adopted ${plural(adopted.files.length, "output file")}`,
			);
			if (verbose) for (const path of adopted.files) log(`  ${path}`);
			recordTiming(stage.name, stageStartedAt, 0, true);
			return false;
		}
		if (current.has(stage.name)) {
			log(
				`${stage.name}: up to date, ${plan ? "would skip" : "skipped"}`,
			);
			if (plan || verbose) logCommand(stage);
			recordTiming(stage.name, stageStartedAt, 0, true);
			return false;
		}
		const reused = reusableDigest(stage, dependencies);
		if (reused !== null) {
			const last = cache?.lastTiming(stage.name);
			log(
				`${stage.name}: unchanged, ${plan ? `would skip${last ? ` (last run ${formatDuration(last.totalMs)})` : ""}` : "skipped"}`,
			);
			if (plan || verbose) logCommand(stage);
			digests.set(stage.name, reused);
			recordTiming(stage.name, stageStartedAt, 0, true);
			return false;
		}
		if (plan) {
			const last = cache?.lastTiming(stage.name);
			if (last) {
				state.estimated += last.totalMs;
				state.knownEstimates += 1;
			}
			log(
				`${stage.name}: would run${last ? ` (last run ${formatDuration(last.totalMs)})` : ""}`,
			);
			logCommand(stage);
			if (stage.cacheable !== false) digests.set(stage.name, null);
			return false;
		}
		return true;
	};
	// What the scheduler says about a stage's wait, as it is recorded.
	const queueFields = ({ queuedMs, memoryWaitMs } = {}) =>
		typeof queuedMs === "number" && typeof memoryWaitMs === "number"
			? { queueMs: queuedMs, memoryWaitMs }
			: {};
	// Records how long a stage took, in this build's report and in the cache,
	// and returns its total time. A failed stage is marked so the next build
	// does not take its timing as a guide.
	const finishTiming = (stage, command, waited, failed) => {
		const total = recordTiming(
			stage.name,
			startedAtOf.get(stage.name),
			command,
			false,
			waited,
		);
		if (failed) timings.at(-1).failed = true;
		cache?.recordTiming(stage.name, {
			commandMs: command,
			totalMs: total,
			...queueFields(waited),
			finishedAt: new Date().toISOString(),
			failed,
		});
		return total;
	};
	// A stage that changed files outside its declared writes fails the build.
	const failUndeclared = (stage, undeclared, command, waited) => {
		state.undeclaredStages.push(stage.name);
		log(
			`${stage.name}: changed ${plural(undeclared.length, "file")} outside its declared writes`,
		);
		for (const path of undeclared.slice(0, 10)) log(`  ${path}`);
		if (undeclared.length > 10)
			log(`  and ${formatCount(undeclared.length - 10)} more`);
		finishTiming(stage, command, waited, true);
		state.failed = true;
		state.failureStatus ??= 1;
		return false;
	};
	// Runs a stage's command and records it. Returns false when it failed.
	// `waited` is how long the scheduler held the stage back. A trial run
	// that found work to do returns NEEDS_FULL_RUN and records nothing.
	const run = async (stage, waited = {}, { trial = false } = {}) => {
		const dependencies = dependencyDigests(stage);
		if (!fullRuns.has(stage.name)) state.started += 1;
		log(
			`${stage.name}: running (${formatCount(state.started)} of ${formatCount(toRun.size)})${trial ? ", trying its cached results first" : ""}`,
		);
		if (verbose) logCommand(stage);
		cache?.begin(stage, { audit: verifyOutputs });
		const commandStartedAt = performance.now();
		let status;
		try {
			status = await execute(stage, {
				verbose,
				prefixed: jobs > 1,
				trial,
			});
		} catch (error) {
			const command = performance.now() - commandStartedAt;
			finishTiming(stage, command, waited, true);
			throw error;
		}
		const command = performance.now() - commandStartedAt;
		if (trial && status === TRIAL_EXIT_CODE) {
			// A trial stops before writing, so this only confirms it did.
			const undeclared = cache?.undeclaredChanges(stage) ?? [];
			if (undeclared.length)
				return failUndeclared(stage, undeclared, command, waited);
			cache?.end(stage.name);
			fullRuns.add(stage.name);
			log(
				`${stage.name}: has work to do after ${formatDuration(command)}, queued with its full memory`,
			);
			return NEEDS_FULL_RUN;
		}
		if (status !== 0) {
			logError(
				`${stage.name} failed with exit code ${status} after ${formatDuration(command)}. Build stopped`,
			);
			finishTiming(stage, command, waited, true);
			state.failed = true;
			state.failureStatus ??= status;
			return false;
		}
		// A stage owns the paths it declares. Whatever else it changed belongs
		// to another stage or to none, so it fails the build and is not
		// recorded: its dependants would not see the change, and it must rerun.
		const undeclared = cache?.undeclaredChanges(stage) ?? [];
		if (undeclared.length)
			return failUndeclared(stage, undeclared, command, waited);
		const digest = cache?.record(stage, dependencies, {
			cacheable: stage.cacheable !== false,
		});
		if (stage.cacheable !== false) digests.set(stage.name, digest ?? null);
		const total = finishTiming(stage, command, waited, false);
		log(`${stage.name}: done in ${formatDuration(total)}`);
		return true;
	};
	return { settle, run, weightOf };
}
