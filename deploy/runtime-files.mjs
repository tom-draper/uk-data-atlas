import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const [target, buildDirectory, ...extra] = process.argv.slice(2);
if (!["web", "api", "both"].includes(target) || extra.length) {
	console.error(
		"Usage: node deploy/runtime-files.mjs <web|api|both> [build-directory]",
	);
	process.exit(1);
}

const root = resolve(buildDirectory ?? join(import.meta.dirname, ".."));
const files = new Set([
	"data/build/atlas.sqlite",
	"data/build/atlas-build.sqlite",
	// The website reads dataset hashes from the cache. Without it, each request
	// rebuilds them from rows.
	"data/build/atlas-cache.sqlite",
	"data/build/artifacts/data-catalog.json",
]);

if (target !== "api") {
	const buildOnly = new Set([
		"build",
		"cache",
		"dev",
		"diagnostics",
		"trace",
		"trace-build",
		"turbopack",
		"types",
	]);
	for (const entry of readdirSync(join(root, ".next"), {
		withFileTypes: true,
	})) {
		if (!buildOnly.has(entry.name))
			files.add(`.next/${entry.name}${entry.isDirectory() ? "/" : ""}`);
	}
	files.add("public/");
	files.add("data/build/website-assets.sqlite");
	files.add("data/build/website-static/");
}

if (target !== "web") {
	for (const path of [
		"atlas-assets/",
		"map-resources/",
		"artifacts/atlas-release.json",
		"artifacts/documents/",
		"artifacts/evidence-documents.json",
		"artifacts/export-manifest.json",
		"artifacts/exports/",
		"artifacts/geometry-sources.json",
		"artifacts/geometry-store/",
		"artifacts/lookup-manifest.json",
		"artifacts/map-resources.json",
		"artifacts/measure-compatibility.json",
		"artifacts/operations.json",
		"artifacts/relationship-candidates.json",
		"artifacts/validation-report.json",
	])
		files.add(`data/build/${path}`);
	files.add("services/api/dist/serve.mjs");
	files.add("services/api/dist/build-download.mjs");
	files.add("services/api/dist/polygon-clipping.cjs");
}

const required = [...files];
if (target !== "api") {
	required.push(
		".next/BUILD_ID",
		".next/server/",
		".next/static/",
		"public/data/boundaries/tiles.json",
	);
}
for (const path of required) {
	const stat = statSync(join(root, path), { throwIfNoEntry: false });
	if (!(path.endsWith("/") ? stat?.isDirectory() : stat?.isFile())) {
		console.error(
			`Missing deployment output ${path}. Build the selected services first.`,
		);
		process.exit(1);
	}
}

process.stdout.write(`${[...files].sort().join("\n")}\n`);
