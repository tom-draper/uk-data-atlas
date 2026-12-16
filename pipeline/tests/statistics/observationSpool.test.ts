import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StatisticsObservation } from "@uk-data-atlas/measures";
import { expect, test } from "vitest";
import { withObservationSpool } from "../../src/statistics/observationSpool.ts";

test("replays numeric and categorical observations across buffers and removes the spool", ({
	onTestFinished,
}) => {
	const directory = mkdtempSync(join(tmpdir(), "atlas-observations-"));
	onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
	const rows: StatisticsObservation[] = Array.from(
		{ length: 2050 },
		(_, i) => ({
			series: i % 2,
			code: `A${i % 37}`,
			period: String(2020 + (i % 3)),
			value: i % 2 ? i / 3 : null,
			upper: i % 5 ? undefined : i + 1,
			lower: i % 7 ? undefined : i - 1,
			status: i % 2 ? undefined : "observed",
			category: i % 2 ? undefined : "yes",
		}),
	);
	withObservationSpool(directory, (open) => {
		const recorder = open("example");
		for (const row of rows) recorder.write(row);
		const replay = recorder.finish();
		expect([...replay()]).toStrictEqual(rows);
		expect([...replay()]).toStrictEqual(rows);
	});
	expect(readdirSync(directory)).toEqual([]);
	expect(() =>
		withObservationSpool(directory, (open) => {
			open("unfinished").write(rows[0]!);
			throw new Error("build failed");
		}),
	).toThrow("build failed");
	expect(readdirSync(directory)).toEqual([]);
});
