import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";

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
	return {
		tsconfigRaw: {
			...tsconfig,
			compilerOptions: {
				...tsconfig.compilerOptions,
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
	};
}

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
function entryPoints(root, stage, files) {
	const listed = new Set(stage.codeInputs ?? []);
	const scripts = files.filter(
		(path) =>
			listed.has(path) && SCRIPT.test(path) && !path.endsWith(".d.ts"),
	);
	return [
		...new Set([
			entryPoint(root, stage),
			...scripts.map((path) => resolve(root, path)),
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

function codeInputs(root, stage, files, metafile, options) {
	const inputs = Object.keys(metafile.inputs).map((path) =>
		relative(root, resolve(root, path)).replaceAll("\\", "/"),
	);
	const runtimeInputs = inputs.includes(
		"packages/atlas-loader/src/catalogueLoader.ts",
	)
		? ["services/api/openapi.yaml"]
		: [];
	for (const input of inputs)
		for (const config of runtimeConfig[input] ?? [])
			runtimeInputs.push(`services/api/config/${config}`);
	if (inputs.includes("pipeline/src/precompile/fingerprint.mjs"))
		runtimeInputs.push("data-release.json");
	const externalImports = new Set(
		(Array.isArray(metafile.outputs)
			? metafile.outputs
			: Object.values(metafile.outputs)
		).flatMap((output) =>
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
	return {
		packages: [...packages.keys()].sort(),
		runtimeOptions,
		files: [
			...new Set([
				...runtimeInputs,
				...inputs,
				...files.filter((path) =>
					(stage.codeInputs ?? []).some((directory) =>
						under(path, directory),
					),
				),
			]),
		],
	};
}

/** Resolve local imports without executing builders or reading generated data. */
export function stageCodeInputs(root, stage, files) {
	const options = bundleOptions(root);
	const { metafile } = buildSync({
		...options,
		entryPoints: entryPoints(root, stage, files).map((entry, index) => ({
			in: entry,
			out: String(index),
		})),
		outdir: ".cache/data-build-code",
	});
	return codeInputs(
		root,
		stage,
		files,
		metafile,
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

export async function prepareStageCodeInputs(root, stages, files) {
	const options = bundleOptions(root);
	const inputs = new Map();
	let metafile;
	try {
		const entries = [
			...new Set(
				stages.flatMap((stage) => entryPoints(root, stage, files)),
			),
		];
		({ metafile } = await build({
			...options,
			entryPoints: entries.map((entry, index) => ({
				in: entry,
				out: String(index),
			})),
			outdir: ".cache/data-build-code",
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
	for (const stage of stages) {
		const parts = entryPoints(root, stage, files).map((path) => {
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
					entry,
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
