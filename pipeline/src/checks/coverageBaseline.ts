import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatCount, type SqlReader } from "@uk-data-atlas/atlas-db";

/**
 * How many areas each dataset reaches, held to a committed baseline.
 *
 * The other checks ask whether what the atlas holds is right. None notices
 * what it stopped holding: a conversion that loses its route leaves fewer
 * areas, and every one that remains is still correct. The baseline has a line
 * for each dataset, method, release the numbers came from and release they are
 * for, so one year's loss is not hidden by another's gain.
 */
export const COVERAGE_BASELINE = "pipeline/src/checks/coverageBaseline.tsv";

export const UPDATE_COVERAGE_BASELINE =
	"node --import tsx scripts/update-coverage-baseline.mts";

/**
 * `areas` is the most areas any one series has a value for in a period, and
 * `values` the areas with a value summed over every series and period, which
 * also falls when only one measure or year is lost.
 */
export type Coverage = { areas: number; values: number };

/** Keyed by the dataset, method, source and target columns, tab separated. */
export type CoverageByGroup = ReadonlyMap<string, Coverage>;

const HEADER = "dataset\tmethod\tsource\ttarget\tareas\tvalues";

/** The coverage of a built `atlas.sqlite`. A published series has source `-`. */
export function readCoverage(database: SqlReader): CoverageByGroup {
	const rows = database
		.prepare(
			`SELECT dataset.slug AS dataset, series.method AS method,
				coalesce(source.geography || ':' || source.release, '-') AS source,
				target.geography || ':' || target.release AS target,
				max(coverage.areas_with_value) AS areas,
				sum(coverage.areas_with_value) AS "values"
			FROM series_coverage coverage
			JOIN series ON series.id = coverage.series_id
			JOIN dataset ON dataset.id = series.dataset_id
			JOIN area_release target ON target.id = series.release_id
			LEFT JOIN series origin ON origin.id = series.derived_from_id
			LEFT JOIN area_release source ON source.id = origin.release_id
			GROUP BY 1, 2, 3, 4`,
		)
		.all();
	return new Map(
		rows.map((row) => [
			[row.dataset, row.method, row.source, row.target].join("\t"),
			{ areas: Number(row.areas), values: Number(row.values) },
		]),
	);
}

export function formatCoverage(coverage: CoverageByGroup): string {
	const lines = [...coverage]
		.map(([group, { areas, values }]) => `${group}\t${areas}\t${values}`)
		.sort();
	return `${[HEADER, ...lines].join("\n")}\n`;
}

export function parseCoverage(text: string): CoverageByGroup {
	const [header, ...lines] = text.trimEnd().split("\n");
	if (header !== HEADER)
		throw new Error(`The coverage baseline does not start "${HEADER}"`);
	const coverage = new Map<string, Coverage>();
	for (const line of lines) {
		const cells = line.split("\t");
		const group = cells.slice(0, 4).join("\t");
		const [areas, values] = cells.slice(4).map(Number);
		if (
			cells.length !== 6 ||
			!Number.isSafeInteger(areas) ||
			!Number.isSafeInteger(values)
		)
			throw new Error(`The coverage baseline has a bad line: "${line}"`);
		if (coverage.has(group))
			throw new Error(`The coverage baseline repeats a line: "${line}"`);
		coverage.set(group, { areas: areas!, values: values! });
	}
	return coverage;
}

export const readCoverageBaseline = (root: string) =>
	parseCoverage(readFileSync(join(root, COVERAGE_BASELINE), "utf8"));

export const writeCoverageBaseline = (
	root: string,
	coverage: CoverageByGroup,
) => writeFileSync(join(root, COVERAGE_BASELINE), formatCoverage(coverage));

const describe = (
	group: string,
	was: Coverage | undefined,
	now: Coverage | undefined,
) => {
	const [dataset, method, source, target] = group.split("\t");
	const from = source === "-" ? "" : ` from ${source}`;
	const change = (key: keyof Coverage) =>
		`${formatCount(was?.[key] ?? 0)} to ${formatCount(now?.[key] ?? 0)}`;
	return `${dataset}, ${method}${from} for ${target}: areas ${change("areas")}, values ${change("values")}`;
};

/**
 * The groups that lost areas or values, largest share of values first, and
 * those that only gained. A group in one side alone counts as none in the other.
 */
export function compareCoverage(
	baseline: CoverageByGroup,
	current: CoverageByGroup,
): { losses: string[]; gains: string[] } {
	const losses: { share: number; text: string }[] = [];
	const gains: string[] = [];
	for (const group of new Set([...baseline.keys(), ...current.keys()])) {
		const was = baseline.get(group);
		const now = current.get(group);
		const text = describe(group, was, now);
		if (was && (!now || now.areas < was.areas || now.values < was.values))
			losses.push({
				share: (now?.values ?? 0) / Math.max(was.values, 1),
				text,
			});
		else if (!was || now!.areas > was.areas || now!.values > was.values)
			gains.push(text);
	}
	losses.sort((left, right) => left.share - right.share);
	return { losses: losses.map(({ text }) => text), gains };
}
