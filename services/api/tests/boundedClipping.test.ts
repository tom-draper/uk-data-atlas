import assert from "node:assert/strict";
import { test, vi } from "vitest";
import * as clipping from "@uk-data-atlas/clipping";
import type { MultiPolygon } from "@uk-data-atlas/geography";
import {
	BoundedClipper,
	type ClipTask,
	clipStep,
} from "@uk-data-atlas/geometry";

const square = (west: number, east: number): MultiPolygon => [
	[
		[
			[west, 0],
			[east, 0],
			[east, 1],
			[west, 1],
			[west, 0],
		],
	],
];

test("clips in a worker and reports a clipper failure rather than throwing", () => {
	const clipper = new BoundedClipper(10_000);
	try {
		const clipped = clipper.clip(
			"intersection",
			square(0, 2),
			square(1, 3),
		);
		assert.deepEqual(
			clipped.status === "clipped" ? clipped.geometry : clipped,
			square(1, 2),
		);
		const difference = clipper.clip("xor", square(0, 2), square(1, 3));
		assert.equal(
			difference.status === "clipped" ? difference.geometry.length : 0,
			2,
		);
		const failed = clipper.clip(
			"intersection",
			{ type: "not a polygon" } as unknown as MultiPolygon,
			square(0, 1),
		);
		assert.deepEqual(failed, {
			status: "failed",
			reason: "Input geometry is not a valid Polygon or MultiPolygon",
		});
		// The worker survives a failure and serves the next clip.
		assert.equal(
			clipper.clip("intersection", square(0, 1), square(0, 1)).status,
			"clipped",
		);
	} finally {
		clipper.close();
	}
});

test("clips against a registered geometry, and keeps it across a restart", () => {
	const clipper = new BoundedClipper(10_000);
	try {
		clipper.register("wide", square(0, 2));
		const clipped = clipper.clip("intersection", square(1, 3), "wide");
		assert.deepEqual(
			clipped.status === "clipped" ? clipped.geometry : clipped,
			square(1, 2),
		);
		// A timeout replaces the worker; registrations must follow it.
		clipper.close();
		assert.equal(
			clipper.clip("intersection", "wide", square(1, 3)).status,
			"clipped",
		);
		assert.deepEqual(
			clipper.clip("intersection", "missing", square(0, 1)),
			{
				status: "failed",
				reason: "No geometry is registered as missing.",
			},
		);
	} finally {
		clipper.close();
	}
});

test("waits for its result when a notification arrives before the worker message", () => {
	const clipper = new BoundedClipper(10_000);
	const wait = Atomics.wait;
	let notifications = 0;
	vi.spyOn(Atomics, "wait").mockImplementation(
		(...args: Parameters<typeof Atomics.wait>) => {
			if (notifications++ === 0) return "ok";
			return wait(...args);
		},
	);
	try {
		const clipped = clipper.clip(
			"intersection",
			square(0, 2),
			square(1, 3),
		);
		assert.deepEqual(
			clipped.status === "clipped" ? clipped.geometry : clipped,
			square(1, 2),
		);
		const separate = clipper.clip(
			"intersection",
			square(0, 1),
			square(2, 3),
		);
		assert.deepEqual(
			separate.status === "clipped" ? separate.geometry : separate,
			[],
		);
	} finally {
		clipper.close();
	}
});

test("trims a large operand to the small one's box without changing the result", () => {
	// A long concave strip, so trimming leaves rings running along the box.
	const strip: MultiPolygon = [
		[
			[
				[0, 0],
				[10, 0],
				[10, 1],
				[5.5, 1],
				[5.5, 0.5],
				[4.5, 0.5],
				[4.5, 1],
				[0, 1],
				[0, 0],
			],
		],
		[
			[
				[20, 0],
				[21, 0],
				[21, 1],
				[20, 1],
				[20, 0],
			],
		],
	];
	const block: MultiPolygon = [
		[
			[
				[4, 0.25],
				[6, 0.25],
				[6, 0.75],
				[4, 0.75],
				[4, 0.25],
			],
		],
	];
	const bounds = [4, 0.25, 6, 0.75] as const;
	const clipper = new BoundedClipper(10_000);
	try {
		clipper.register("strip", strip);
		const area = (geometry: MultiPolygon) =>
			geometry.reduce(
				(sum, polygon) =>
					sum +
					polygon.reduce((ringSum, ring, index) => {
						let twice = 0;
						for (let at = 1; at < ring.length; at += 1)
							twice +=
								ring[at - 1]![0] * ring[at]![1] -
								ring[at]![0] * ring[at - 1]![1];
						return (
							ringSum +
							(index === 0 ? 1 : -1) * Math.abs(twice / 2)
						);
					}, 0),
				0,
			);
		for (const operation of ["intersection", "difference"] as const) {
			const trimmed = clipper.clip(operation, block, "strip", [
				...bounds,
			]);
			const untrimmed = clipping[operation](block, strip);
			assert.equal(trimmed.status, "clipped");
			if (trimmed.status !== "clipped") continue;
			assert.ok(
				Math.abs(area(trimmed.geometry) - area(untrimmed)) < 1e-12,
			);
		}
		const inside = clipper.clip("intersection", block, "strip", [
			...bounds,
		]);
		assert.ok(
			inside.status === "clipped" &&
				Math.abs(area(inside.geometry) - 0.75) < 1e-12,
		);
	} finally {
		clipper.close();
	}
});

test("runs tasks on several threads and hands results back in order", () => {
	function* task(index: number): ClipTask<string> {
		// Tasks of different lengths, so they finish out of order.
		let width = 0;
		for (let step = 0; step <= index % 3; step += 1) {
			const clipped = yield* clipStep(
				"intersection",
				square(0, 2 + index),
				square(1, 3 + index + step),
			);
			if (clipped.status !== "clipped") return clipped.reason;
			width =
				clipped.geometry[0]![0]![1]![0] -
				clipped.geometry[0]![0]![0]![0];
		}
		return `${index}:${width}`;
	}
	const run = (threads: number) => {
		const clipper = new BoundedClipper(10_000, threads);
		const results: string[] = [];
		try {
			clipper.run(
				Array.from({ length: 12 }, (_, index) => task(index)),
				(result, index) => results.push(`${index}=${result}`),
			);
		} finally {
			clipper.close();
		}
		return results;
	};
	const serial = run(1);
	assert.equal(serial.length, 12);
	assert.deepEqual(run(3), serial);
});

test("a task that throws stops the run", () => {
	const clipper = new BoundedClipper(10_000, 2);
	function* failing(): ClipTask<number> {
		yield* clipStep("intersection", square(0, 2), square(1, 3));
		throw new Error("task failed");
	}
	try {
		assert.throws(
			() => clipper.run([failing(), failing()], () => {}),
			/task failed/,
		);
		// The clipper still serves clips afterwards.
		assert.equal(
			clipper.clip("intersection", square(0, 2), square(1, 3)).status,
			"clipped",
		);
	} finally {
		clipper.close();
	}
});

test("a clip can carry its own timeout in place of the clipper's", () => {
	// A ring of many vertices, so the clip outlasts a millisecond.
	const circle = (radius: number): MultiPolygon => {
		const ring = Array.from({ length: 50_000 }, (_, step) => {
			const angle = (2 * Math.PI * step) / 50_000;
			return [radius * Math.cos(angle), radius * Math.sin(angle)] as [
				number,
				number,
			];
		});
		return [[[...ring, ring[0]!]]];
	};
	function* task(): ClipTask<string> {
		const clipped = yield {
			operation: "xor",
			first: circle(1),
			second: circle(1.5),
			timeoutMs: 1,
		};
		return clipped.status === "failed" ? clipped.reason : "clipped";
	}
	const clipper = new BoundedClipper(60_000);
	const results: string[] = [];
	try {
		clipper.run([task()], (result) => results.push(result));
	} finally {
		clipper.close();
	}
	assert.deepEqual(results, ["Clipping did not finish within 1 ms."]);
});

test("replaces a worker that a large clip has swollen", async () => {
	let started = 0;
	const count = () => started++;
	const settle = () => new Promise((resolve) => setImmediate(resolve));
	const clipper = new BoundedClipper(60_000);
	// Finely toothed along its top, so the sweep holds every tooth.
	const teeth = 200_000;
	const toothed: MultiPolygon = [
		[
			[
				[0, 0],
				[1, 0],
				...Array.from(
					{ length: teeth },
					(_, index): [number, number] => [
						1 - index / teeth,
						index % 2 ? 1 : 2,
					],
				),
				[0, 0],
			],
		],
	];
	try {
		clipper.register("fixed", square(0, 2));
		const overlap = () =>
			clipper.clip("intersection", square(1, 3), "fixed");
		const expected = { status: "clipped", geometry: square(1, 2) };
		assert.deepEqual(overlap(), expected);
		// Workers are announced late, so let those so far go by.
		await settle();
		process.on("worker", count);
		assert.equal(
			clipper.clip("union", toothed, square(3, 4)).status,
			"clipped",
		);
		// The new worker is given the registered geometry again.
		assert.deepEqual(overlap(), expected);
		assert.deepEqual(overlap(), expected);
		await settle();
		assert.equal(started, 1);
	} finally {
		clipper.close();
		process.off("worker", count);
	}
});
