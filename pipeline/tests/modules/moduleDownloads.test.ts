import assert from "node:assert/strict";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "vitest";
import type { ModuleBuild } from "@uk-data-atlas/datasets/registry";
import {
	AssembleError,
	assembleModules,
} from "../../src/modules/assembleModules";
import {
	fileFact,
	sha256OfFile,
	sqlitePath,
} from "../../src/modules/buildModules";
import {
	cachedDownload,
	compressModules,
	unpackFile,
} from "../../src/modules/moduleDownloads";
import { buildFixtureRelease } from "../fixtures/moduleFixtures";

const MODULES = ["core", "economy", "health"];

const compressedFixture = async (t: TestContext) => {
	const root = mkdtempSync(join(tmpdir(), "module-downloads-"));
	t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	await buildFixtureRelease(root);
	const release = join(root, "release");
	const builds: Record<string, ModuleBuild> = {};
	for (const id of MODULES) {
		const file = await fileFact(release, sqlitePath(id), "sqlite");
		builds[id] = {
			status: "built",
			bytes: file.bytes,
			files: [file],
			rows: {},
		};
	}
	const compressed: string[] = [];
	const options = {
		builds,
		built: release,
		cache: join(root, "cache"),
		record: join(root, "record.json"),
		onCompress: (path: string) => compressed.push(path),
	};
	return { root, release, builds, options, compressed };
};

const shaOf = (build: ModuleBuild) =>
	build.status === "built" ? build.files[0]!.sha256 : "";

test("compressed databases unpack to the same bytes and are recorded", async (t) => {
	const { root, builds, options } = await compressedFixture(t);
	const files = await compressModules(options);
	assert.deepEqual(
		JSON.parse(readFileSync(options.record, "utf8")).files,
		files,
	);
	for (const id of MODULES) {
		const sha256 = shaOf(builds[id]!);
		const packed = cachedDownload(options.cache, sha256);
		assert.equal(files[sha256]!.bytes, statSync(packed).size);
		assert.equal(files[sha256]!.sha256, await sha256OfFile(packed));
		const plain = join(root, "unpacked", id);
		await unpackFile(packed, plain);
		assert.equal(await sha256OfFile(plain), sha256);
	}
});

test("only missing or damaged files are compressed again", async (t) => {
	const { builds, options, compressed } = await compressedFixture(t);
	const first = await compressModules(options);
	assert.equal(compressed.length, MODULES.length);
	compressed.length = 0;
	assert.deepEqual(await compressModules(options), first);
	assert.deepEqual(compressed, []);

	const damaged = cachedDownload(options.cache, shaOf(builds["economy"]!));
	writeFileSync(damaged, "damaged");
	assert.deepEqual(await compressModules(options), first);
	assert.deepEqual(compressed, [sqlitePath("economy")]);

	delete builds["health"];
	await compressModules(options);
	assert.equal(readdirSync(options.cache).length, MODULES.length - 1);
});

test("the assembler gives the same file from compressed databases", async (t) => {
	const { root, release, builds, options } = await compressedFixture(t);
	const assemble = (out: string) =>
		assembleModules({
			root: release,
			modules: ["economy", "health"],
			out: join(root, out),
		});
	await assemble("plain.sqlite");
	await compressModules(options);
	for (const id of MODULES) {
		const plain = join(release, sqlitePath(id));
		renameSync(plain, join(root, `${id}.moved`));
		renameSync(
			cachedDownload(options.cache, shaOf(builds[id]!)),
			`${plain}.zst`,
		);
	}
	await assemble("packed.sqlite");
	assert.equal(
		await sha256OfFile(join(root, "packed.sqlite")),
		await sha256OfFile(join(root, "plain.sqlite")),
	);
	assert.equal(existsSync(join(root, "packed.sqlite.parts")), false);

	const health = join(release, `${sqlitePath("health")}.zst`);
	writeFileSync(health, readFileSync(health).subarray(0, 200));
	await assert.rejects(
		assemble("cut.sqlite"),
		(error) =>
			error instanceof AssembleError &&
			/health.*cannot be unpacked/.test(error.message),
	);
	assert.equal(existsSync(join(root, "cut.sqlite.parts")), false);
	assert.equal(existsSync(join(root, "cut.sqlite")), false);
});
