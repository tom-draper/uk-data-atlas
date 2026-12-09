import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	buildLog,
	formatCount,
	formatDuration,
	repoPath,
} from "@uk-data-atlas/atlas-db";
import { parseScriptArgs } from "../lib/args.ts";
import { isMainModule } from "../lib/entrypoint.ts";
import { readBenchmark, score } from "../notional/benchmark.ts";
import { readCovariates } from "../notional/census.ts";
import {
	baseline,
	DEFAULT_OPTIONS,
	mainMethod,
	OPEN_BOUND_FACTOR,
	partition,
	type MainOptions,
} from "../notional/estimate.ts";
import {
	EARLIER_DAYS,
	GENERAL_DAY,
	LATER_DAY,
	LOCAL_LAST,
	readNotionalInputs,
} from "../notional/inputs.ts";
import {
	calibrate,
	LOCAL_BOUND_FACTOR,
	residuals,
} from "../notional/local/backtest.ts";
import { notionals } from "../notional/local/estimate.ts";
import { readLocalInputs } from "../notional/local/inputs.ts";
import { writeLocalNotional } from "../notional/local/store.ts";
import {
	accuracyMarkdown,
	writeNotional,
	type StoredMethod,
} from "../notional/store.ts";
import { writeWardEstimates } from "../notional/storeWards.ts";
import { checkWardSeatTotals, wardPieces } from "../notional/wards.ts";

/**
 * Notional 2019 general election results on the 2024 constituencies, scored
 * against a published set when one is given. It also estimates general election
 * party shares by ward and notional local election results on wards new at
 * each boundary review. The build runs it with no arguments. To score it by hand:
 *
 *   tsx src/stages/build-notional-elections.ts [--source <checkout>] [--benchmark <csv>]
 *
 * `--source` is a built checkout to read (default: this one). The output is
 * written under this checkout's `data/build/notional-elections`, and the
 * shipped methods are copied into the atlas by `assemble-atlas`.
 */

const LABELS: Record<string, string> = {
	baseline: "Baseline: residents, uniform within old seat",
	"local-only": "Local results, seat average where missing",
	"local-ukip": "Plus UKIP for the Brexit Party",
	modelled: "Plus census model and adult raking (main)",
	open: "Main, without CC BY-SA local results",
};

/** The methods shipped in the atlas, see `copyNotional.ts`. */
const SHIPS = {
	modelled: {
		model: "notional-sharealike",
		label: "Notional 2019 general election on the 2024 seats, with CC BY-SA local results",
	},
	open: {
		model: "notional-open",
		label: "Notional 2019 general election on the 2024 seats, without CC BY-SA local results",
	},
};

const VARIANTS: [string, MainOptions][] = [
	["local-only", { model: "none", ukipForBrexit: false, rake: false }],
	["local-ukip", { model: "none", ukipForBrexit: true, rake: false }],
	["modelled", DEFAULT_OPTIONS],
];

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const started = performance.now();
	const root = resolve(dirname(scriptPath), "../../..");
	const { values } = parseScriptArgs({
		source: { type: "string" },
		benchmark: { type: "string" },
	});
	const source =
		typeof values.source === "string" ? resolve(values.source) : root;
	const inputs = readNotionalInputs(source);
	const covariates = readCovariates(inputs);
	const parts = partition(inputs, covariates, GENERAL_DAY);
	buildLog.info(
		`${formatCount(parts.pieces.length)} pieces from ${formatCount(parts.units.length)} local contests; ${formatCount(parts.changed.size)} seats changed`,
	);
	const benchmark =
		typeof values.benchmark === "string"
			? readBenchmark(resolve(values.benchmark))
			: undefined;
	const open = {
		...inputs,
		local: inputs.local.filter((source) => !source.shareAlike),
	};
	const openParts = partition(open, covariates, GENERAL_DAY);
	const openEstimate = mainMethod(open, openParts);
	const methods: StoredMethod[] = [
		{ method: "baseline", estimate: baseline(inputs, parts) },
		...VARIANTS.map(([method, options]) => ({
			method,
			estimate: mainMethod(inputs, parts, options),
			...(method === "modelled" && { ships: SHIPS.modelled }),
		})),
		{
			method: "open",
			estimate: openEstimate,
			boundFactor: OPEN_BOUND_FACTOR,
			inputs: open,
			ships: SHIPS.open,
		},
	];
	for (const method of methods) {
		if (!benchmark) continue;
		method.score = score(method.estimate, benchmark, parts.changed);
		buildLog.info(
			`${method.method}: ${method.score.mae.toFixed(3)} points mean absolute error, ${method.score.winnersDiffer} winners differ`,
		);
	}
	const main = methods.find((m) => m.method === "modelled")!;
	const markdown = accuracyMarkdown(
		inputs,
		methods,
		(method) => LABELS[method] ?? method,
		"modelled",
	);
	const output = writeNotional(root, inputs, parts, methods, main, markdown);
	const local = readLocalInputs(source);
	const releases = [
		...new Set([...local.elections.map((e) => e.release), local.latest]),
	].sort();
	writeWardEstimates(
		root,
		(function* () {
			for (const [method, earlier, earlierParts, estimate] of [
				[main.method, inputs, parts, main.estimate],
				["open", open, openParts, openEstimate],
			] as const) {
				const additional = local.elections.filter(
					(e) =>
						e.period > LOCAL_LAST &&
						e.period <= LATER_DAY &&
						(method !== "open" || !e.shareAlike),
				);
				const later = {
					...earlier,
					...inputs.later,
					oldSeats: inputs.newSeats,
					local: [...earlier.local, ...additional],
					wards: new Map([
						...earlier.wards,
						...additional.map(
							(e) =>
								[e.release, local.wardsOf(e.release)] as const,
						),
					]),
				};
				const laterParts = partition(later, covariates, LATER_DAY);
				const laterEstimate = mainMethod(later, laterParts);
				const laterInputs: [string, string][] = [
					...later.generalKeys.map((key): [string, string] => [
						"general election",
						key,
					]),
					...additional.flatMap((e) =>
						e.keys.map((key): [string, string] => [
							`local election ${e.period}`,
							key,
						]),
					),
				];
				for (const [period, read, pieces, result, sources] of [
					[GENERAL_DAY, earlier, earlierParts, estimate, []],
					[LATER_DAY, later, laterParts, laterEstimate, laterInputs],
				] as const) {
					let maxError = 0;
					let unplaced = 0;
					for (const release of releases) {
						const { rows, unplacedAdults } = wardPieces(
							read,
							pieces,
							result,
							local.adults,
							read.wards.get(release) ?? local.wardsOf(release),
						);
						maxError = Math.max(
							maxError,
							checkWardSeatTotals(
								rows,
								read.general,
								result.seats,
							),
						);
						unplaced = Math.max(unplaced, unplacedAdults);
						yield {
							method,
							period,
							release,
							rows,
							inputs: sources,
						};
					}
					buildLog.info(
						`Ward estimates ${method} ${period}: ${releases.length} releases; maximum seat-party difference ${maxError.toExponential(2)} votes; up to ${formatCount(Math.round(unplaced))} unplaced adults`,
					);
				}
				// The earlier elections were fought on the 2019 seats, so their
				// votes are spread over the same pieces, onto the latest wards only.
				for (const day of EARLIER_DAYS) {
					const read = {
						...earlier,
						...inputs.earlierGenerals.get(day)!,
					};
					const pieces = partition(read, covariates, day);
					const result = mainMethod(read, pieces);
					const { rows, unplacedAdults } = wardPieces(
						read,
						pieces,
						result,
						local.adults,
						read.wards.get(local.latest) ??
							local.wardsOf(local.latest),
					);
					const maxError = checkWardSeatTotals(
						rows,
						read.general,
						result.seats,
					);
					yield {
						method,
						period: day,
						release: local.latest,
						rows,
						inputs: read.generalKeys.map(
							(key): [string, string] => [
								"general election",
								key,
							],
						),
					};
					buildLog.info(
						`Ward estimates ${method} ${day}: maximum seat-party difference ${maxError.toExponential(2)} votes; ${formatCount(Math.round(unplacedAdults))} unplaced adults`,
					);
				}
			}
		})(),
	);
	const wards = notionals(local);
	const backtest = residuals(local, wards);
	writeLocalNotional(root, local, wards, backtest, LOCAL_BOUND_FACTOR);
	buildLog.info(
		`${formatCount(wards.length)} local notional wards; bound factor ${calibrate(backtest).factor.toFixed(2)} measured, ${LOCAL_BOUND_FACTOR} shipped`,
	);
	buildLog.info(
		`Notional estimates in ${formatDuration(performance.now() - started)}, to ${repoPath(output)}`,
	);
}
