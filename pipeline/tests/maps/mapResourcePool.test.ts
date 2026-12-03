import assert from "node:assert/strict";
import { test } from "vitest";
import {
	mapResourceConcurrency,
	mapResourceJobMemoryMb,
	mapResourceMemoryBudget,
	runMapResourceJobs,
	type Job,
} from "../../src/maps/mapResourcePool.ts";

const fixture = new URL("./fixtures/resourceWorker.mjs", import.meta.url);
const jobs = (ids: string[]): Job[] =>
	ids.map((id) => ({
		root: "",
		release: {
			id,
			geography: "ward",
			title: id,
			source: { publisher: "", url: "", licence: { name: "" } },
		},
		areasPath: "",
		artifact: "",
		path: "",
		memoryMb: 640,
	}));
test("returns results in inventory order despite out-of-order completion", async () => {
	const results = await runMapResourceJobs(
		jobs(["slow", "fast"]),
		2,
		fixture,
	);
	assert.deepEqual(
		results.map(
			(result) =>
				"unavailable" in result && [
					result.unavailable.boundaryRelease,
					result.unavailable.reason,
				],
		),
		[
			["slow", "fixture reason"],
			["fast", "fixture reason"],
		],
	);
});
test.each(["fail", "crash"])("names the release on worker %s", async (id) => {
	await assert.rejects(
		runMapResourceJobs(jobs(["slow", id]), 2, fixture),
		new RegExp(`ward/${id} worker failed`),
	);
});

test("sizes workers for a 7.6 GiB host and respects memory reservations", () => {
	const gib = 1024 ** 3;
	assert.equal(mapResourceConcurrency(7.6 * gib, 12, 0), 2);
	assert.ok(Math.abs(mapResourceMemoryBudget(7.6 * gib, 0) - 5.6 * gib) < 1);
	assert.equal(mapResourceConcurrency(5.9 * gib, 12, 0), 1);
	assert.equal(mapResourceConcurrency(7.6 * gib, 12, 3), 3);
	assert.equal(mapResourceMemoryBudget(7.6 * gib, 3), Infinity);
	assert.equal(mapResourceMemoryBudget(7.6 * gib, 2, 5120), 4 * gib);
	assert.equal(mapResourceMemoryBudget(7.6 * gib, 2, 8192), 7 * gib);
});

test("memory admission keeps large releases apart and runs them first", async () => {
	const budget = 4 * 1024 ** 3;
	const run = async (sizes: number[]) => {
		const queue = jobs(
			sizes.map((_, i) => (i === 0 ? "slow" : `fast${i}`)),
		);
		sizes.forEach((memoryMb, i) => (queue[i]!.memoryMb = memoryMb));
		const completed: number[] = [];
		await runMapResourceJobs(
			queue,
			3,
			fixture,
			(index) => completed.push(index),
			budget,
		);
		return completed;
	};
	// The slow release fills the budget, so the others wait for it.
	const alone = await run([4096, 640, 640]);
	assert.equal(alone[0], 0);
	assert.deepEqual(alone.slice(1).sort(), [1, 2]);
	// Small releases share the budget and finish around the slow one.
	const shared = await run([640, 640, 640]);
	assert.equal(shared.at(-1), 0);
	assert.deepEqual(shared.slice(0, 2).sort(), [1, 2]);
	// One larger than the budget still runs, alone once the others finish.
	assert.deepEqual(await run([640, 8192]), [0, 1]);
	assert.equal(mapResourceJobMemoryMb(0), 640);
	assert.equal(mapResourceJobMemoryMb(7 * 1024 ** 2), 1224);
	assert.equal(mapResourceJobMemoryMb(60 * 1024 ** 2), 4096);
});
