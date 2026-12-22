import {
	atlasDatabasePath,
	formatCount,
	openReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";
import {
	COVERAGE_BASELINE,
	compareCoverage,
	readCoverage,
	readCoverageBaseline,
	UPDATE_COVERAGE_BASELINE,
} from "./coverageBaseline.ts";

/** The losses a failure names. The baseline's diff has the rest. */
const NAMED_LOSSES = 20;

/** The coverage of the atlas built under `repositoryRoot`. */
export function readAtlasCoverage(repositoryRoot: string) {
	const database = openReadOnlyDatabase(atlasDatabasePath(repositoryRoot));
	try {
		return readCoverage(database);
	} finally {
		database.release();
	}
}

/**
 * Checks that no dataset reaches fewer areas than the committed baseline says.
 * Throws naming the losses, and returns how many lines it checked and which
 * gained, since a gain the baseline does not record can be lost unnoticed.
 */
export function verifyCoverage(repositoryRoot: string): {
	checked: number;
	gains: string[];
} {
	const baseline = readCoverageBaseline(repositoryRoot);
	const { losses, gains } = compareCoverage(
		baseline,
		readAtlasCoverage(repositoryRoot),
	);
	if (losses.length) {
		const unnamed = losses.length - NAMED_LOSSES;
		throw new Error(
			[
				`${formatCount(losses.length)} of ${formatCount(baseline.size)} lines in ${COVERAGE_BASELINE} lost coverage:`,
				...losses.slice(0, NAMED_LOSSES).map((loss) => `  ${loss}`),
				...(unnamed > 0 ? [`  and ${formatCount(unnamed)} more`] : []),
				`If the loss is meant, run ${UPDATE_COVERAGE_BASELINE} and commit the file.`,
			].join("\n"),
		);
	}
	return { checked: baseline.size, gains };
}
