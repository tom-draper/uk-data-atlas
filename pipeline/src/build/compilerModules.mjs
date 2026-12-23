/**
 * The code that reads a dataset's sources, which only some stages run.
 *
 * Every declaration loads its source reader with `await import(...)`, so a
 * stage that uses the declarations never loads the readers. A bundler follows
 * those imports all the same, which would key every such stage on every
 * reader. The modules listed here are left out of those keys, and
 * `compilerGuard.mjs` stops a stage that loads one its key leaves out.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const DECLARATIONS = "packages/datasets/src";
const LAZY_IMPORT = /\bawait\s+import\(\s*["'](\.[^"']+)["']\s*,?\s*\)/g;

/** Absolute paths of the modules the dataset declarations load on demand. */
export function compilerModules(root) {
	const directory = join(root, DECLARATIONS);
	if (!existsSync(directory)) return [];
	const modules = new Set();
	for (const file of readdirSync(directory, { recursive: true })) {
		if (!file.endsWith(".ts")) continue;
		const path = join(directory, file);
		for (const [, specifier] of readFileSync(path, "utf8").matchAll(
			LAZY_IMPORT,
		))
			modules.add(resolve(dirname(path), specifier));
	}
	return [...modules].sort();
}

/**
 * Whether a stage's key leaves these modules out. One `keyedOnSource` compiles
 * the datasets, so it is keyed on them and may load them.
 */
export const excludesCompilers = (stage) =>
	stage.cacheable !== false && !stage.keyedOnSource;

/** Tells the guard which stage it is in and what the stage may not load. */
export const COMPILER_GUARD_ENVIRONMENT = "DATA_BUILD_COMPILER_GUARD";

/** The environment that makes a stage fail if it loads code its key omits. */
export function guardEnvironment(root, stage, environment = {}) {
	if (!excludesCompilers(stage)) return {};
	const guard = new URL("./compilerGuard.mjs", import.meta.url).href;
	return {
		[COMPILER_GUARD_ENVIRONMENT]: JSON.stringify({
			stage: stage.name,
			modules: compilerModules(root),
		}),
		NODE_OPTIONS:
			`${environment.NODE_OPTIONS ?? ""} --import=${guard}`.trim(),
	};
}
