import assert from "node:assert/strict";
import cluster, { type Worker } from "node:cluster";
import { afterEach, beforeEach, test } from "vitest";
import { installPrimaryBuildSlot } from "../src/mapResources/buildSlot";

let uninstall: () => void;
beforeEach(() => {
	uninstall = installPrimaryBuildSlot();
});
afterEach(() => uninstall());

const worker = () => {
	const state = { granted: 0, connected: true };
	const value = {
		isConnected: () => state.connected,
		send: () => {
			state.granted++;
		},
	} as unknown as Worker;
	return {
		state,
		say: (type: string) => cluster.emit("message", value, { type }),
		die: () => {
			state.connected = false;
			cluster.emit("disconnect", value);
		},
	};
};

test("one worker builds at a time, in the order they asked", () => {
	const [first, second, third] = [worker(), worker(), worker()];
	for (const each of [first, second, third]) each.say("build-slot.request");
	assert.deepEqual(
		[first, second, third].map(({ state }) => state.granted),
		[1, 0, 0],
	);
	first.say("build-slot.release");
	assert.deepEqual([second.state.granted, third.state.granted], [1, 0]);
	second.say("build-slot.release");
	assert.equal(third.state.granted, 1);
});

test("a worker that dies gives up its slot or its place", () => {
	const [first, second, third] = [worker(), worker(), worker()];
	for (const each of [first, second, third]) each.say("build-slot.request");
	second.die();
	assert.equal(third.state.granted, 0);
	first.die();
	assert.deepEqual([second.state.granted, third.state.granted], [0, 1]);
});
