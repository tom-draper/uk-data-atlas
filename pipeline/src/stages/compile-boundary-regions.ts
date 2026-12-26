/** Joins the published ward and LSOA properties sidecars into region files. */
import { join } from "node:path";
import { buildLog, elapsedSince, formatCount } from "@uk-data-atlas/atlas-db";
import { writeBoundaryPropertyRegions } from "../precompile/boundaryPropertyRegions.ts";
import { readJson } from "../lib/json.ts";
import { ROOT } from "../precompile/paths.ts";
import { OUT_DIR } from "../precompile/websiteOutput.ts";

const startedAt = performance.now();
const summaries = await writeBoundaryPropertyRegions({
	root: ROOT,
	core: await readJson(join(OUT_DIR, "gazetteer.core.json")),
});
for (const { path, features, unplaced } of summaries)
	buildLog.artifact("chunks", path, {
		status: `${formatCount(features)} features, ${formatCount(unplaced)} unplaced`,
	});
buildLog.info(
	`Joined ${formatCount(summaries.length)} boundary property releases by region in ${elapsedSince(startedAt)}`,
);
