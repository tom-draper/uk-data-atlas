import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { sha256Hex } from "../lib/hash.ts";
import { compilerModules, excludesCompilers } from "./compilerModules.mjs";

const require = createRequire(
	new URL("../../../services/api/package.json", import.meta.url),
);
const { build, buildSync } = require("esbuild");

const runtimeConfig = {
	"pipeline/src/stages/build-derived-boundaries.ts": [
		"area-source-adapters.json",
	],
	"pipeline/src/stages/build-area-inventory.ts": [
		"area-source-adapters.json",
		"area-property-adapters.json",
	],
	"pipeline/src/relationships/buildCrosswalkInventory.ts": [
		"crosswalk-adapters.json",
	],
	"pipeline/src/stages/build-relationship-candidates.ts": [
		"crosswalk-adapters.json",
	],
	"pipeline/src/crosswalk-weights/buildWeightAtoms.ts": [
		"crosswalk-adapters.json",
	],
	"pipeline/src/stages/build-relationship-paths.ts": [
		"relationship-paths.json",
	],
	"pipeline/src/stages/build-analysis-geographies.ts": [
		"analysis-geographies.json",
	],
	"pipeline/src/stages/build-validation-report.ts": [
		"measure-totals.json",
		"validation-waivers.json",
	],
};
const repoPath = (root, path) =>
	relative(root, resolve(root, path)).replaceAll("\\", "/");
const under = (path, directory) =>
	path === directory || path.startsWith(`${directory}/`);

function bundleOptions(root) {
	// Resolve workspace exports before treating third-party packages as external.
	const tsconfig = JSON.parse(
		readFileSync(join(root, "tsconfig.json"), "utf8"),
	);
	const paths = { ...tsconfig.compilerOptions?.paths };
	for (const directory of readdirSync(join(root, "packages"), {
		withFileTypes: true,
	})) {
		if (!directory.isDirectory()) continue;
		const path = join(root, "packages", directory.name);
		// Untracked leftovers such as a gitignored node_modules are not packages.
		if (!existsSync(join(path, "package.json"))) continue;
		const manifest = JSON.parse(
			readFileSync(join(path, "package.json"), "utf8"),
		);
		const exports =
			typeof manifest.exports === "string"
				? { ".": manifest.exports }
				: manifest.exports;
		for (const [subpath, target] of Object.entries(exports ?? {})) {
			if (typeof target !== "string")
				throw new Error(
					`Unsupported workspace export: ${manifest.name}${subpath}`,
				);
			paths[
				subpath === "."
					? manifest.name
					: manifest.name + subpath.slice(1)
			] = [join(path, target)];
		}
	}
	// Modules are strict already. Left in, these only add a directive.
	const {
		strict: _,
		alwaysStrict: __,
		...compilerOptions
	} = tsconfig.compilerOptions ?? {};
	return {
		tsconfigRaw: {
			...tsconfig,
			compilerOptions: {
				...compilerOptions,
				baseUrl: root,
				paths,
			},
		},
		absWorkingDir: root,
		bundle: true,
		write: false,
		metafile: true,
		platform: "node",
		format: "esm",
		packages: "external",
		external: ["public/data", "data/build", "data/source"].map((path) =>
			join(root, path, "*"),
		),
		logLevel: "silent",
		// The bundle is hashed to key the stage. Dropping comments, types and
		// layout leaves only what the stage can run, so an edit to any of
		// those, or to an export the stage never uses, does not rerun it.
		minifyWhitespace: true,
		minifySyntax: true,
		legalComments: "none",
	};
}

/** The options for a stage whose key leaves the source readers out. */
const withoutCompilers = (root, options) => ({
	...options,
	external: [...options.external, ...compilerModules(root)],
});

const OUT_DIRECTORY = ".cache/data-build-code";

/** The bundled text of each entry point, by its index in the build. */
const bundleHashes = (outputFiles) =>
	new Map(
		outputFiles
			.filter((file) => file.path.endsWith(".js"))
			.map((file) => [
				Number(basename(file.path, ".js")),
				sha256Hex(file.contents),
			]),
	);

const SCRIPT = /\.(?:[cm]?[jt]sx?)$/;

function entryPoint(root, stage) {
	const script = stage.args.find((argument) => SCRIPT.test(argument));
	if (!script)
		throw new Error(`No script entry point for cached stage ${stage.name}`);
	return resolve(root, script);
}

// A worker started by path is listed in codeInputs rather than imported, so
// its own imports are followed as if it were a second entry point. Only a
// script named on its own counts: a listed directory is hashed, not traced.
function listedScripts(stage, files) {
	const listed = new Set(stage.codeInputs ?? []);
	return files.filter(
		(path) =>
			listed.has(path) && SCRIPT.test(path) && !path.endsWith(".d.ts"),
	);
}

function entryPoints(root, stage, files) {
	return [
		...new Set([
			entryPoint(root, stage),
			...listedScripts(stage, files)
				.map((path) => resolve(root, path))
				.sort(),
		]),
	];
}

// One stage's share of a bundle that may have more than one of its entries.
function mergeMetafiles(metafiles) {
	return {
		inputs: Object.assign({}, ...metafiles.map((entry) => entry.inputs)),
		outputs: metafiles.flatMap((entry) => entry.outputs),
	};
}

/** The files whose code is in the bundle, less those only passed through. */
function bundledFiles(root, outputs) {
	const bundled = new Set();
	for (const output of outputs)
		for (const [path, { bytesInOutput }] of Object.entries(output.inputs))
			if (bytesInOutput > 0) bundled.add(repoPath(root, path));
	return bundled;
}

/**
 * What a stage's code is. `files` is every file it reaches, and `hashed` the
 * ones keyed by their own text: the config it reads by path and the
 * `codeInputs` it lists. Its imports are keyed by `bundle`, the code left
 * once unused exports, types and comments are gone. A stage that is
 * `keyedOnSource` records hashes of its source, so all of its files count.
 */
function codeInputs(root, stage, files, { metafile, bundle }, options) {
	const inputs = Object.keys(metafile.inputs).map((path) =>
		repoPath(root, path),
	);
	const outputs = Array.isArray(metafile.outputs)
		? metafile.outputs
		: Object.values(metafile.outputs);
	const bundled = bundledFiles(root, outputs);
	const runtimeInputs = bundled.has(
		"packages/atlas-loader/src/catalogueLoader.ts",
	)
		? ["services/api/openapi.yaml"]
		: [];
	for (const input of bundled)
		for (const config of runtimeConfig[input] ?? [])
			runtimeInputs.push(`services/api/config/${config}`);
	if (bundled.has("pipeline/src/precompile/fingerprint.mjs"))
		runtimeInputs.push("data-release.json");
	const externalImports = new Set(
		outputs.flatMap((output) =>
			output.imports
				.filter((item) => item.external)
				.map((item) => item.path),
		),
	);
	const packages = new Map();
	for (const [input, metadata] of Object.entries(metafile.inputs)) {
		for (const imported of metadata.imports) {
			if (
				!imported.external ||
				!externalImports.has(imported.path) ||
				imported.path.startsWith("@/") ||
				imported.path.startsWith("node:") ||
				builtinModules.includes(imported.path) ||
				imported.path.startsWith(".") ||
				imported.path.startsWith("/")
			)
				continue;
			const name = imported.path.startsWith("@")
				? imported.path.split("/").slice(0, 2).join("/")
				: imported.path.split("/")[0];
			const localRequire = createRequire(resolve(root, input));
			let directory = dirname(localRequire.resolve(imported.path));
			while (true) {
				try {
					const manifest = JSON.parse(
						readFileSync(join(directory, "package.json"), "utf8"),
					);
					if (manifest.name === name) {
						packages.set(`${name}@${manifest.version}`, true);
						break;
					}
				} catch (error) {
					if (error.code !== "ENOENT") throw error;
				}
				const parent = dirname(directory);
				if (parent === directory)
					throw new Error(
						`Cannot find package manifest for ${imported.path}`,
					);
				directory = parent;
			}
		}
	}
	const runtimeOptions = Object.fromEntries(
		[
			"target",
			"jsx",
			"jsxFactory",
			"jsxFragmentFactory",
			"jsxImportSource",
			"experimentalDecorators",
			"emitDecoratorMetadata",
			"useDefineForClassFields",
			"verbatimModuleSyntax",
		]
			.filter((key) => key in options)
			.map((key) => [key, options[key]]),
	);
	const listed = files.filter((path) =>
		(stage.codeInputs ?? []).some((directory) => under(path, directory)),
	);
	const all = [...new Set([...runtimeInputs, ...inputs, ...listed])];
	const scripts = new Set(listedScripts(stage, files));
	return {
		packages: [...packages.keys()].sort(),
		runtimeOptions,
		bundle,
		files: all,
		hashed: stage.keyedOnSource
			? [...all].sort()
			: [
					...new Set([
						...runtimeInputs,
						...listed.filter((path) => !scripts.has(path)),
					]),
				].sort(),
	};
}

/** Resolve local imports without executing builders or reading generated data. */
export function stageCodeInputs(root, stage, files) {
	const options = excludesCompilers(stage)
		? withoutCompilers(root, bundleOptions(root))
		: bundleOptions(root);
	const entries = entryPoints(root, stage, files);
	const { metafile, outputFiles } = buildSync({
		...options,
		entryPoints: entries.map((entry, index) => ({
			in: entry,
			out: String(index),
		})),
		outdir: OUT_DIRECTORY,
	});
	const hashes = bundleHashes(outputFiles);
	return codeInputs(
		root,
		stage,
		files,
		{ metafile, bundle: entries.map((_, index) => hashes.get(index)) },
		options.tsconfigRaw.compilerOptions,
	);
}

// esbuild bundles each entry independently with code splitting off. Recover
// the source files for an entry by following its edges in the shared graph.
function entryMetafile(metafile, output) {
	const inputs = new Map();
	const pending = [output.entryPoint];
	while (pending.length) {
		const path = pending.pop();
		if (inputs.has(path)) continue;
		const input = metafile.inputs[path];
		if (!input) return null;
		inputs.set(path, input);
		for (const imported of input.imports)
			if (!imported.external) pending.push(imported.path);
	}
	return {
		inputs: Object.fromEntries(inputs),
		outputs: output.cssBundle
			? [output, metafile.outputs[output.cssBundle]]
			: [output],
	};
}

/** The code inputs of every stage that can be scanned ahead of the build. */
export async function prepareStageCodeInputs(root, stages, files) {
	const options = bundleOptions(root);
	const [excluding, including] = [true, false].map((excludes) =>
		stages.filter((stage) => excludesCompilers(stage) === excludes),
	);
	const groups = await Promise.all([
		prepareGroup(root, excluding, files, withoutCompilers(root, options)),
		prepareGroup(root, including, files, options),
	]);
	return new Map(groups.flatMap((inputs) => [...inputs]));
}

async function prepareGroup(root, stages, files, options) {
	const inputs = new Map();
	if (!stages.length) return inputs;
	let entries;
	let metafile;
	let outputFiles;
	try {
		entries = [
			...new Set(
				stages.flatMap((stage) => entryPoints(root, stage, files)),
			),
		];
		({ metafile, outputFiles } = await build({
			...options,
			entryPoints: entries.map((entry, index) => ({
				in: entry,
				out: String(index),
			})),
			outdir: OUT_DIRECTORY,
		}));
	} catch {
		// A preceding stage may generate an import before its consumer runs.
		// Fall back to resolving that stage when it actually needs a key.
		return inputs;
	}
	const outputs = new Map(
		Object.values(metafile.outputs)
			.filter((output) => output.entryPoint)
			.map((output) => [resolve(root, output.entryPoint), output]),
	);
	const hashes = bundleHashes(outputFiles);
	const bundles = new Map(
		entries.map((path, index) => [path, hashes.get(index)]),
	);
	for (const stage of stages) {
		const paths = entryPoints(root, stage, files);
		const parts = paths.map((path) => {
			const output = outputs.get(path);
			return output && entryMetafile(metafile, output);
		});
		if (!parts.every(Boolean)) continue;
		const entry = mergeMetafiles(parts);
		try {
			inputs.set(
				stage.name,
				codeInputs(
					root,
					stage,
					files,
					{
						metafile: entry,
						bundle: paths.map((path) => bundles.get(path)),
					},
					options.tsconfigRaw.compilerOptions,
				),
			);
		} catch {
			// Defer package resolution errors until the stage needs a key.
		}
	}
	return inputs;
}

export function stageCodeFiles(root, stage, files) {
	return stageCodeInputs(root, stage, files).files;
}
