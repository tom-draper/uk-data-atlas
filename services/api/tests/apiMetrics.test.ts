import assert from "node:assert/strict";
import { test } from "vitest";
import { ApiMetrics } from "../src/usage/apiMetrics";

test("exports the location projection cache's shards and events", (t) => {
	const metrics = new ApiMetrics(
		"release",
		() => undefined,
		() => ({
			maxShards: 8,
			loadedShards: ["first", "second"],
			reads: 5,
			loads: 3,
			evictions: 1,
			loadSeconds: 0.25,
		}),
	);
	t.onTestFinished(() => metrics.close());
	const text = metrics.render();
	assert.match(
		text,
		/^atlas_api_location_projection_cache_shards\{kind="loaded"\} 2$/m,
	);
	assert.match(
		text,
		/^atlas_api_location_projection_cache_shards\{kind="limit"\} 8$/m,
	);
	assert.match(
		text,
		/^atlas_api_location_projection_cache_events_total\{event="eviction"\} 1$/m,
	);
	assert.match(
		text,
		/^atlas_api_location_projection_cache_load_seconds_total 0.25$/m,
	);
});

test("leaves the location projection cache out when there is none", (t) => {
	const metrics = new ApiMetrics("release");
	t.onTestFinished(() => metrics.close());
	assert.doesNotMatch(metrics.render(), /location_projection_cache/);
});

test("exports each bounded cache's bytes and entries", (t) => {
	const metrics = new ApiMetrics(
		"release",
		() => undefined,
		() => undefined,
		() => undefined,
		() => ({
			observation: { entries: 3, bytes: 1200, maxBytes: 4096 },
			download: undefined,
		}),
	);
	t.onTestFinished(() => metrics.close());
	const text = metrics.render();
	assert.match(
		text,
		/^atlas_api_cache_bytes\{cache="observation",kind="used"\} 1200$/m,
	);
	assert.match(
		text,
		/^atlas_api_cache_bytes\{cache="observation",kind="limit"\} 4096$/m,
	);
	assert.match(text, /^atlas_api_cache_entries\{cache="observation"\} 3$/m);
	assert.doesNotMatch(text, /cache="download"/);
});

test("leaves cache budgets out when no cache reports one", (t) => {
	const metrics = new ApiMetrics("release");
	t.onTestFinished(() => metrics.close());
	assert.doesNotMatch(metrics.render(), /atlas_api_cache_bytes/);
});
