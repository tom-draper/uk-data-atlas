import { build } from "esbuild";
import { resolve } from "node:path";

await build({
	absWorkingDir: resolve(import.meta.dirname, ".."),
	entryPoints: {
		serve: "scripts/serve.ts",
		"build-download": "scripts/build-download.ts",
		"profile-startup": "scripts/profile-startup.ts",
		"usage-report": "scripts/usage-report.ts",
	},
	outdir: "dist",
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	target: "node24",
	format: "esm",
	sourcemap: true,
	banner: {
		js: 'import { createRequire as runtimeRequire } from "node:module"; const require = runtimeRequire(import.meta.url);',
	},
});

// The clipper starts this as a worker, from beside the bundle that uses it.
await build({
	absWorkingDir: resolve(import.meta.dirname, "../../.."),
	entryPoints: ["packages/geometry/src/clipWorker.ts"],
	outfile: "services/api/dist/clip-worker.mjs",
	bundle: true,
	platform: "node",
	target: "node24",
	format: "esm",
});
