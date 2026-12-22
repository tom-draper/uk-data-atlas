import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, formatCount } from "@uk-data-atlas/atlas-db";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UPDATE_COVERAGE_BASELINE } from "../checks/coverageBaseline.ts";
import { verifyCoverage } from "../checks/verifyCoverage.ts";
import { writeStageStamp } from "../storage/stageStamp.ts";

/**
 * The `verify-coverage` check stage: no dataset reaches fewer areas than the
 * committed baseline records.
 */
const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const root = resolve(dirname(scriptPath), "../../..");
	const { checked, gains } = verifyCoverage(root);
	writeStageStamp(root, "verify-coverage", { lines: String(checked) });
	buildLog.info(
		`${formatCount(checked)} coverage lines hold at least the areas in the baseline`,
	);
	if (gains.length)
		buildLog.info(
			`${formatCount(gains.length)} gained coverage. Run ${UPDATE_COVERAGE_BASELINE} to hold them to it`,
		);
}
