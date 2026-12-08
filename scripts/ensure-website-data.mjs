import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { buildLog } from "../packages/atlas-db/src/buildTiming.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const options = { cwd: root, shell: process.platform === "win32" };
const force = process.env.ATLAS_FORCE_DATA_BUILD === "1";
// Only whether the published files are current. The parity checks that
// `pnpm data:verify` adds read build intermediates and are slow, and a failed
// one is not a reason to regenerate the data.
const fresh =
	!force &&
	spawnSync("pnpm", ["exec", "tsx", "scripts/verify/data.mts"], options)
		.status === 0;

if (fresh) {
	buildLog.info("Local data is up to date, skipping regeneration");
} else {
	const child = spawnSync("pnpm", ["data:build"], {
		...options,
		stdio: "inherit",
	});
	if (child.error) throw child.error;
	if (child.signal) process.kill(process.pid, child.signal);
	if (child.status !== 0) process.exit(child.status ?? 1);
}

for (const script of [
	"scripts/build-seo-data.mts",
	"scripts/build-conversion-manifests.mts",
]) {
	const step = spawnSync("pnpm", ["exec", "tsx", script], {
		...options,
		stdio: "inherit",
	});
	if (step.error) throw step.error;
	if (step.signal) process.kill(process.pid, step.signal);
	if (step.status !== 0) process.exit(step.status ?? 1);
}
