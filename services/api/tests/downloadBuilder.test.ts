import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { DownloadBuild } from "@uk-data-atlas/geometry";
import { sha256 } from "@uk-data-atlas/artifacts";
import { afterAll, test } from "vitest";
import {
	createDownloadBuilder,
	downloadHeader,
} from "../src/mapResources/downloadBuilder";

const directory = mkdtempSync(join(tmpdir(), "atlas-download-builder-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const script = (name: string, source: string) => {
	const path = join(directory, `${name}.mjs`);
	writeFileSync(path, source);
	return pathToFileURL(path);
};

const build = {
	release: { geography: "ward", boundaryRelease: "synthetic" },
	names: new Map([["A1", "Alpha"]]),
} as unknown as DownloadBuild;

const body = Buffer.alloc(300_000, "body");
const header = downloadHeader({ body, contentHash: sha256(body) });

test("a download is built in another process and returned whole", async () => {
	const builder = createDownloadBuilder(
		"/root",
		script(
			"echo",
			`import { deserialize } from "node:v8";
			import { buffer } from "node:stream/consumers";
			const job = deserialize(await buffer(process.stdin));
			if (job.repositoryRoot !== "/root" || job.build.names.get("A1") !== "Alpha") process.exit(1);
			process.stdout.write(${JSON.stringify(header.slice(0, 40))});
			await new Promise((resolve) => setTimeout(resolve, 20));
			process.stdout.write(${JSON.stringify(header.slice(40))});
			process.stdout.write(Buffer.alloc(300_000, "body"));`,
		),
	);
	const built = await builder!(build);
	assert.equal(built?.contentHash, sha256(body));
	assert.ok(built?.body.equals(body));
});

test("a build that writes nothing is unavailable", async () => {
	const builder = createDownloadBuilder("/root", script("empty", ""));
	assert.equal(await builder!(build), undefined);
});

test("a build cut short or failing under its heap cap is an error", async () => {
	let held = 0;
	const slot = async () => {
		held++;
		return () => {
			held--;
		};
	};
	const short = createDownloadBuilder(
		"/root",
		script(
			"short",
			`process.stdout.write(${JSON.stringify(`${header}bo`)})`,
		),
		slot,
	);
	await assert.rejects(short!(build), /cut short/);
	const greedy = createDownloadBuilder(
		"/root",
		script(
			"greedy",
			`import v8 from "node:v8";
			process.exit(v8.getHeapStatistics().heap_size_limit < 512 * 2 ** 20 ? 9 : 0);`,
		),
		slot,
		64,
	);
	await assert.rejects(greedy!(build), /exited with 9/);
	assert.equal(held, 0);
});

test("without the bundled script there is no builder", () => {
	assert.equal(
		createDownloadBuilder(
			"/root",
			pathToFileURL(join(directory, "absent.mjs")),
		),
		undefined,
	);
});
