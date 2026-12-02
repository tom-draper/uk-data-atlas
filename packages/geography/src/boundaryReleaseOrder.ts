import type { BoundaryRelease } from "./boundaryRegistry.ts";

/**
 * The parts of a boundary release that place it in time. Registry records
 * satisfy it, and so do the narrower release shapes the site and the API's
 * clients hold.
 */
export type DatedBoundaryRelease = Pick<BoundaryRelease, "id"> &
	Partial<Pick<BoundaryRelease, "geography" | "temporalCoverage">> & {
		deprecation?: unknown;
		status?: unknown;
	};

/** Whether a release is planned: drawn from a made order, not yet published. */
export const isPlannedBoundaryRelease = (release: {
	status?: unknown;
}): boolean => release.status === "planned";

/** A release's month as `YYYY-MM`, from its id; undefined when it has none. */
export const releaseMonth = (id: string): string | undefined =>
	/^(\d{4}-(0[1-9]|1[0-2]))(?:-|$)/.exec(id)?.[1];

/**
 * The month a boundary snapshot represents. Releases with a year-only id use
 * the earliest month their registry metadata permits, rather than sorting by
 * the spelling of the id. A coverage written as a range, as `1997/2001`, is
 * dated by its start.
 */
export const boundaryReleaseMonth = (
	release: DatedBoundaryRelease,
): string | undefined => {
	const coverage = /^(\d{4})(?:-(0[1-9]|1[0-2]))?(?:[-/]|$)/.exec(
		release.temporalCoverage ?? "",
	);
	return (
		releaseMonth(release.id) ??
		(coverage ? `${coverage[1]}-${coverage[2] ?? "01"}` : undefined)
	);
};

/** Oldest first, with ids only breaking ties between equally dated snapshots. */
export const compareBoundaryReleases = (
	left: DatedBoundaryRelease,
	right: DatedBoundaryRelease,
) => {
	const leftMonth = boundaryReleaseMonth(left);
	const rightMonth = boundaryReleaseMonth(right);
	return (
		(leftMonth && rightMonth
			? leftMonth.localeCompare(rightMonth)
			: leftMonth
				? -1
				: rightMonth
					? 1
					: 0) || left.id.localeCompare(right.id)
	);
};

/** Newest first: the reverse of {@link compareBoundaryReleases}. */
export const compareBoundaryReleasesNewestFirst = (
	left: DatedBoundaryRelease,
	right: DatedBoundaryRelease,
) => compareBoundaryReleases(right, left);

export type BoundaryReleaseChoice = {
	/** Only releases of this geography; any geography when omitted. */
	geography?: string;
	/** Only releases dated to this month (`YYYY-MM`) or earlier. */
	onOrBefore?: string;
	/**
	 * Whether a deprecated release may be chosen. Off by default; a caller
	 * that weighs a deprecation against its replacement itself turns it on.
	 */
	includeDeprecated?: boolean;
};

/**
 * Whether a release may be chosen as the newest or current one. This is the
 * one place that decides which releases are candidates at all, so every
 * resolver of the newest release agrees on it. A planned release never is,
 * even where deprecated releases are let in: its areas do not exist yet.
 */
export const isSelectableBoundaryRelease = (
	release: DatedBoundaryRelease,
	{
		includeDeprecated = false,
	}: Pick<BoundaryReleaseChoice, "includeDeprecated"> = {},
): boolean =>
	!isPlannedBoundaryRelease(release) &&
	(includeDeprecated || release.deprecation === undefined);

/**
 * The newest boundary release among some, or undefined when none qualifies.
 * Releases dated to a month are preferred over undated ones, which cannot be
 * placed against them; among the dated, the latest month wins, and the id
 * breaks a tie between same-month variants (so `-v2` beats its original).
 * With `onOrBefore`, only dated releases on or before that month count.
 */
export const newestBoundaryRelease = <Release extends DatedBoundaryRelease>(
	releases: Iterable<Release>,
	choice: BoundaryReleaseChoice = {},
): Release | undefined => {
	let newestDated: Release | undefined;
	let newestUndated: Release | undefined;
	for (const release of releases) {
		if (
			(choice.geography !== undefined &&
				release.geography !== choice.geography) ||
			!isSelectableBoundaryRelease(release, choice)
		)
			continue;
		const month = boundaryReleaseMonth(release);
		if (month === undefined) {
			if (
				choice.onOrBefore === undefined &&
				(!newestUndated ||
					compareBoundaryReleases(release, newestUndated) > 0)
			)
				newestUndated = release;
			continue;
		}
		if (choice.onOrBefore !== undefined && month > choice.onOrBefore)
			continue;
		if (!newestDated || compareBoundaryReleases(release, newestDated) > 0)
			newestDated = release;
	}
	return newestDated ?? newestUndated;
};
