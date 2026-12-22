import { buildLog, formatCount } from "@uk-data-atlas/atlas-db";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	COVERAGE_BASELINE,
	compareCoverage,
	readCoverageBaseline,
	writeCoverageBaseline,
} from "../pipeline/src/checks/coverageBaseline.ts";
import { readAtlasCoverage } from "../pipeline/src/checks/verifyCoverage.ts";

/**
 * Rewrites the coverage baseline from the built `atlas.sqlite`, for a change
 * that is meant to alter how many areas a dataset reaches. Lists what was
 * lost, which the commit should explain.
 */
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const current = readAtlasCoverage(root);
const { losses, gains } = compareCoverage(
	existsSync(join(root, COVERAGE_BASELINE))
		? readCoverageBaseline(root)
		: new Map(),
	current,
);
writeCoverageBaseline(root, current);
for (const loss of losses) buildLog.info(`Lost: ${loss}`);
buildLog.info(
	`Wrote ${formatCount(current.size)} lines to ${COVERAGE_BASELINE}: ${formatCount(losses.length)} lost coverage and ${formatCount(gains.length)} gained`,
);
