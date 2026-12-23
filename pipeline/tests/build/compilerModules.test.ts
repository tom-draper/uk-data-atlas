import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import {
	prepareStageCodeInputs,
	stageCodeInputs,
} from "../../src/build/code.mjs";
import {
	compilerModules,
	guardEnvironment,
} from "../../src/build/compilerModules.mjs";

function fixture() {
	const root = realpathSync(
		mkdtempSync(join(tmpdir(), "atlas-compiler-modules-")),
	);
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	write("package.json", '{"type":"module"}');
	write("tsconfig.json", "{}");
	write(
		"packages/datasets/src/crime/dataset.ts",
		`import { title } from "./title.ts";
		type Fields = import("./types.ts").Fields;
		export const crime = {
			title,
			read: async () => (await import("./source.ts")).rows(),
		};`,
	);
	write("packages/datasets/src/crime/types.ts", "export type Fields = [];");
	write("packages/datasets/src/crime/title.ts", 'export const title = "a";');
	write(
		"packages/datasets/src/crime/source.ts",
		'import { parse } from "./parse.ts"; export const rows = () => parse(1);',
	);
	write(
		"packages/datasets/src/crime/parse.ts",
		"export const parse = (value: number) => value;",
	);
	write(
		"scripts/title.ts",
		'import { crime } from "../packages/datasets/src/crime/dataset.ts"; console.log(crime.title);',
	);
	write(
		"scripts/rows.ts",
		'import { crime } from "../packages/datasets/src/crime/dataset.ts"; console.log(await crime.read());',
	);
	write(
		"scripts/worker.ts",
		`import { Worker } from "node:worker_threads";
		new Worker(new URL("./rows.ts", import.meta.url));`,
	);
	const stage = (name: string, options = {}) => ({
		name,
		args: [`scripts/${name}.ts`],
		cacheable: true,
		codeInputs: [],
		...options,
	});
	const files = () =>
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((file) => file.isFile())
			.map((file) =>
				join(file.parentPath, file.name).slice(root.length + 1),
			);
	return { root, write, stage, files };
}

test("finds the modules declarations load on demand, not their types", () => {
	const { root } = fixture();
	expect(compilerModules(root)).toEqual([
		join(root, "packages/datasets/src/crime/source.ts"),
	]);
	expect(compilerModules(join(root, "scripts"))).toEqual([]);
});

test("only a stage keyed on its source is keyed on the source readers", async () => {
	const { root, write, stage, files } = fixture();
	const stages = [
		stage("title"),
		{ ...stage("title", { keyedOnSource: true }), name: "datasets" },
	];
	const keys = async () => {
		const batched = await prepareStageCodeInputs(root, stages, files());
		return stages.map((entry) => {
			const serial = stageCodeInputs(root, entry, files());
			const { files: scanned, ...rest } = batched.get(entry.name)!;
			expect({ ...rest, files: [...scanned].sort() }).toEqual({
				...serial,
				files: [...serial.files].sort(),
			});
			return serial;
		});
	};
	const [title, datasets] = await keys();
	const reader = "packages/datasets/src/crime/parse.ts";
	expect(title!.files).not.toContain(reader);
	expect(title!.packages).toEqual([]);
	expect(datasets!.hashed).toContain(reader);
	write(reader, "export const parse = (value: number) => value + 1;");
	const [titleAfter, datasetsAfter] = await keys();
	expect(titleAfter!.bundle).toEqual(title!.bundle);
	expect(datasetsAfter!.bundle).not.toEqual(datasets!.bundle);
	write("packages/datasets/src/crime/title.ts", 'export const title = "b";');
	expect((await keys())[0]!.bundle).not.toEqual(title!.bundle);
});

test.each([[], ["--import", "tsx"]])(
	"a stage fails when it loads code its key leaves out %s %s",
	(...loader: string[]) => {
		const { root, stage } = fixture();
		const run = (name: string, options = {}) => {
			const entry = stage(name, options);
			return spawnSync(
				process.execPath,
				[...loader, join(root, entry.args[0]!)],
				{
					cwd: resolve(import.meta.dirname, "../../.."),
					encoding: "utf8",
					env: {
						...process.env,
						...guardEnvironment(root, entry, process.env),
					},
				},
			);
		};
		expect(run("title")).toMatchObject({ status: 0, stdout: "a\n" });
		for (const name of ["rows", "worker"]) {
			const { status, stderr } = run(name);
			expect(status).toBe(1);
			expect(stderr).toMatch(
				new RegExp(`Stage ${name} loads .*/crime/source\\.ts`),
			);
		}
		expect(run("rows", { keyedOnSource: true })).toMatchObject({
			status: 0,
			stdout: "1\n",
		});
	},
	30_000,
);

test("the guard keeps the Node options already set", () => {
	const { root, stage } = fixture();
	expect(
		guardEnvironment(root, stage("title"), {
			NODE_OPTIONS: "--max-old-space-size=512",
		}).NODE_OPTIONS,
	).toMatch(/^--max-old-space-size=512 --import=file:.*compilerGuard\.mjs$/);
	expect(
		guardEnvironment(root, stage("sources", { cacheable: false })),
	).toEqual({});
});

test("the declarations load without any source reader", () => {
	const root = resolve(import.meta.dirname, "../../..");
	const { status, stderr } = spawnSync(
		process.execPath,
		[
			"--import",
			"tsx",
			"--input-type=module",
			"--eval",
			'await import("@uk-data-atlas/datasets");',
		],
		{
			cwd: join(root, "pipeline"),
			encoding: "utf8",
			env: {
				...process.env,
				...guardEnvironment(
					root,
					{ name: "declarations", cacheable: true },
					process.env,
				),
			},
		},
	);
	expect(stderr).toBe("");
	expect(status).toBe(0);
}, 30_000);
