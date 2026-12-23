/**
 * Loaded ahead of a stage, and of the workers and processes it starts, whose
 * key leaves out the code that reads dataset sources. Loading that code would
 * let an edit to it go unnoticed and the stage's old output be reused, so it
 * fails here instead.
 */
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { COMPILER_GUARD_ENVIRONMENT } from "./compilerModules.mjs";

const { stage, modules } = JSON.parse(
	process.env[COMPILER_GUARD_ENVIRONMENT] ?? '{"modules":[]}',
);
const excluded = new Set(modules);

registerHooks({
	resolve(specifier, context, nextResolve) {
		const resolved = nextResolve(specifier, context);
		if (
			resolved.url.startsWith("file:") &&
			excluded.has(fileURLToPath(resolved.url))
		)
			throw new Error(
				`Stage ${stage} loads ${fileURLToPath(resolved.url)}, which reads a dataset's sources. Its cache key leaves that code out, so read what the datasets stage wrote instead, or set keyedOnSource on the stage.`,
			);
		return resolved;
	},
});
