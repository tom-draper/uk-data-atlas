import { isMainModule } from "./src/lib/entrypoint.ts";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseBuildArgs } from "./src/build/args.mjs";
import {
	createBuildReport,
	logBuildHeader,
	logPlanForecast,
	logRunProblems,
} from "./src/build/report.mjs";
import { planBuild, resolveChecks, selectStages } from "./src/build/select.mjs";
import { createRunState, createStageRunner } from "./src/build/stage-run.mjs";
import {
	createDigestTracker,
	findCurrentStages,
} from "./src/build/digests.mjs";
import { createStageCache } from "./src/build/cache.mjs";
import { guardEnvironment } from "./src/build/compilerModules.mjs";
import { buildDataStages } from "./src/build/graph.mjs";
import { EXPECTED_STAGE_SECONDS } from "./src/build/expected-durations.mjs";
import {
	configureStageMemory,
	priorityOrder,
	resolveLimits,
	runSchedule,
	searchPriorityOrder,
} from "./src/build/scheduler.mjs";
import {
	buildLog,
	formatDuration,
} from "../packages/atlas-db/src/buildTiming.ts";
import { TRIAL_ENVIRONMENT } from "./src/lib/trialRun.ts";

export { planBuild, resolveChecks };
export { formatAssetTree } from "./src/build/report.mjs";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

/**
 * @typedef {{ name: string, dependencies: string[], dependencyOutputs?: Record<string, string[]>, args: string[], check?: boolean, cacheable?: boolean, isCurrent?: () => boolean | Promise<boolean>, memoryMb?: number, cpuSlots?: number, trial?: { memoryMb: number }, compact?: { memoryMb: number, variable: string, workers: number, normalWorkers?: number, normalBudgetMb?: number, memoryVariable?: string }, workerEnvironment?: Record<string, string>, outputs?: string[], requiredOutputs?: string[], codeInputs?: string[], writes?: string[], rawInputs?: string[] | ((root: string) => string[] | { paths: string[], presence: string[] }) }} Stage
 * @param {{
 *   argv?: string[],
 *   stages?: Stage[],
 *   execute?: (stage: Stage, options: { verbose: boolean, prefixed: boolean, trial: boolean }) => number | Promise<number>,
 *   limits?: { jobs: number, memoryMb: number },
 *   log?: (line: string) => void,
 *   logError?: (message: string) => void,
 *   createCache?: () => ReturnType<typeof createStageCache> | null,
 *   env?: Record<string, string | undefined>,
 * }} [options]
 */
export async function runBuild({
	argv = [],
	stages = buildDataStages,
	execute = executeStage,
	log = buildLog.info,
	logError = buildLog.error,
	createCache = () => null,
	limits = { jobs: 1, memoryMb: Infinity },
	env = process.env,
} = {}) {
	const {
		jobs,
		verifyChecks,
		checksOnly,
		verifyOutputs,
		from,
		only,
		plan,
		adopt,
		verbose,
		useCache,
	} = parseBuildArgs({ argv, stages, limits });
	const { selected, skippedChecks, checks, isCheck } = selectStages({
		stages: stages.map((stage) => {
			const configured = configureStageMemory(
				stage,
				limits.memoryMb,
				env,
				jobs,
			);
			return useCache
				? configured
				: {
						...configured,
						trial: undefined,
						workerEnvironment: {
							...configured.workerEnvironment,
							DATA_BUILD_NO_CACHE: "1",
						},
					};
		}),
		from,
		only,
		checksOnly,
		verifyChecks,
		env,
	});
	const startedAt = performance.now();
	const buildStartedAt = new Date().toISOString();
	const cache = createCache();
	const { timings, recordTiming, reportSummary } = createBuildReport({
		cache,
		log,
		plan,
		adopt,
		verbose,
		startedAt,
		buildStartedAt,
	});
	const state = createRunState();
	try {
		if (adopt) {
			if (!cache) throw new Error("--adopt requires a stage cache.");
			cache.validateAdoption(
				selected.filter((stage) => stage.cacheable !== false),
			);
		}
		// --from and --no-cache rerun every stage they select, and record them.
		const reuse = cache !== null && useCache && from === undefined;
		// A stage that always runs may know its work is already done, and then
		// it is skipped without a command. Its digest is the same either way.
		const current =
			useCache && from === undefined && !adopt
				? await findCurrentStages(selected)
				: new Set();
		if (reuse && !adopt) await cache.prepareCode?.(selected, jobs);
		const { digests, dependencyDigests, reusableDigest, stagesToRun } =
			createDigestTracker({ stages, selected, cache, reuse, current });
		const toRun = adopt ? new Set() : stagesToRun();
		logBuildHeader({
			log,
			adopt,
			plan,
			selected,
			toRun,
			skippedChecks,
			checks,
			isCheck,
			jobs,
			memoryMb: limits.memoryMb,
		});
		const { settle, run, weightOf } = createStageRunner({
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
		});
		if (adopt || plan) for (const stage of selected) settle(stage);
		else {
			await runSchedule({
				stages: selected,
				settle,
				run,
				jobs,
				memoryMb: limits.memoryMb,
				order: await scheduleOrder({
					selected,
					toRun,
					cache,
					weightOf,
					jobs,
					memoryMb: limits.memoryMb,
					log,
				}),
			});
		}
		logRunProblems({ log, ...state });
		if (state.failureStatus !== null) return state.failureStatus;
		// An undeclared write is a bug in the graph: the cache would not see it.
		if (state.undeclaredStages.length) {
			logError("Output verification failed.");
			return 1;
		}
		logPlanForecast({
			log,
			plan,
			adopt,
			selected,
			toRun,
			jobs,
			memoryMb: limits.memoryMb,
			estimated: state.estimated,
			knownEstimates: state.knownEstimates,
			weightOf,
		});
		return 0;
	} catch (error) {
		state.failed = true;
		throw error;
	} finally {
		reportSummary(state.failed);
	}
}

/**
 * The order stages start in when several can run at once: the one that
 * replays the last build's timings soonest, using each stage's expected
 * duration where it has no timing. Without either, it is longest work first.
 */
async function scheduleOrder({
	selected,
	toRun,
	cache,
	weightOf,
	jobs,
	memoryMb,
	log,
}) {
	if (jobs <= 1) return selected;
	const timed = [...toRun].some((name) => {
		const last = cache?.lastTiming(name);
		return (
			(last && !last.failed) ||
			Object.hasOwn(EXPECTED_STAGE_SECONDS, name)
		);
	});
	if (!timed) return priorityOrder(selected, weightOf);
	const { order, plainMs, expectedMs } = await searchPriorityOrder({
		stages: selected,
		weightOf,
		jobs,
		memoryMb,
	});
	if (expectedMs < plainMs)
		log(
			`Stage order replays the last timings in ${formatDuration(expectedMs)}, against ${formatDuration(plainMs)} for longest work first`,
		);
	return order;
}

const relayScript = fileURLToPath(
	new URL("./src/build/relay.mjs", import.meta.url),
);

/**
 * Runs the stage's command with its output indented under the stage line, or
 * with the stage's name in front of each line when stages run at once. The
 * relay prefixes each line of stdout and stderr as it arrives.
 */
function executeStage(
	stage,
	{ verbose = false, prefixed = false, trial = false } = {},
) {
	const env = { ...process.env, ...stage.workerEnvironment };
	delete env.DATA_BUILD_RELAY_PREFIX;
	delete env[TRIAL_ENVIRONMENT];
	if (trial) env[TRIAL_ENVIRONMENT] = "1";
	Object.assign(env, guardEnvironment(repositoryRoot, stage, env));
	if (verbose) env.DATA_BUILD_VERBOSE = "1";
	if (prefixed) env.DATA_BUILD_RELAY_PREFIX = `  [${stage.name}] `;
	return new Promise((resolveStatus, reject) => {
		const child = spawn(
			process.execPath,
			[
				relayScript,
				stage.name === "sources" ? "pnpm" : process.execPath,
				...stage.args,
			],
			{ cwd: repositoryRoot, stdio: "inherit", env },
		);
		child.once("error", (error) =>
			reject(
				new Error(`Cannot start stage ${stage.name}: ${error.message}`),
			),
		);
		child.once("close", (status, signal) => {
			if (signal)
				reject(
					new Error(
						`${stage.name} was terminated by ${signal}. Build stopped`,
					),
				);
			else resolveStatus(status ?? 1);
		});
	});
}

if (isMainModule(import.meta.url)) {
	try {
		process.exitCode = await runBuild({
			argv: process.argv.slice(2),
			createCache: createStageCache,
			limits: resolveLimits(),
		});
	} catch (error) {
		buildLog.error(error.message);
		process.exitCode = 1;
	}
}
