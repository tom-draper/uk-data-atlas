import { describe, expect, it } from "vitest";
import {
	boundaryReleaseMonth,
	compareBoundaryReleases,
	compareBoundaryReleasesNewestFirst,
	isPlannedBoundaryRelease,
	isSelectableBoundaryRelease,
	newestBoundaryRelease,
} from "../src";

const deprecation = {
	deprecated: "2026-10-26",
	replacedBy: "2001-12-ew-bgc-v2",
	reason: "Thinned.",
};

describe("newestBoundaryRelease", () => {
	it("chooses the latest month, whatever order the releases come in", () => {
		const releases = [
			{ id: "2024-05-uk-bgc" },
			{ id: "2026-05-uk-bgc" },
			{ id: "2025-12-uk-bgc" },
		];
		expect(newestBoundaryRelease(releases)?.id).toBe("2026-05-uk-bgc");
		expect(newestBoundaryRelease([...releases].reverse())?.id).toBe(
			"2026-05-uk-bgc",
		);
	});

	it("breaks a same-month tie by id, so a later variant wins", () => {
		expect(
			newestBoundaryRelease([
				{ id: "2025-05-uk-bgc-v2" },
				{ id: "2025-05-uk-bgc" },
			])?.id,
		).toBe("2025-05-uk-bgc-v2");
	});

	it("dates a year-only id by its temporal coverage, not its spelling", () => {
		expect(
			newestBoundaryRelease([
				{ id: "2022-sc-bfc", temporalCoverage: "2022-12" },
				{ id: "2022-06-uk-bgc" },
			])?.id,
		).toBe("2022-sc-bfc");
	});

	it("prefers a dated release to an undated one", () => {
		const releases = [
			{ id: "2005-uk", temporalCoverage: "2005" },
			{ id: "undated-uk" },
			{ id: "1945-uk", temporalCoverage: "1945" },
		];
		expect(newestBoundaryRelease(releases)?.id).toBe("2005-uk");
		expect(newestBoundaryRelease(releases.slice(1, 2))?.id).toBe(
			"undated-uk",
		);
	});

	it("dates a coverage range by its start", () => {
		const releases = [
			{ id: "2005-uk", temporalCoverage: "2005" },
			{ id: "1997-uk", temporalCoverage: "1997/2001" },
			{ id: "1983-uk", temporalCoverage: "1983/1992" },
		];
		expect(boundaryReleaseMonth(releases[1]!)).toBe("1997-01");
		expect(
			[...releases].sort(compareBoundaryReleases).map(({ id }) => id),
		).toEqual(["1983-uk", "1997-uk", "2005-uk"]);
		expect(
			newestBoundaryRelease(releases, { onOrBefore: "2000-01" })?.id,
		).toBe("1997-uk");
	});

	it("keeps to the geography asked for", () => {
		const releases = [
			{ id: "2026-05-uk-bgc", geography: "ward" },
			{ id: "2024-07-uk-bgc", geography: "constituency" },
		];
		expect(
			newestBoundaryRelease(releases, { geography: "constituency" })?.id,
		).toBe("2024-07-uk-bgc");
		expect(
			newestBoundaryRelease(releases, { geography: "parish" }),
		).toBeUndefined();
	});

	it("chooses the newest on or before a month, skipping undated releases", () => {
		const releases = [
			{ id: "2023-12-uk-bgc" },
			{ id: "2024-05-uk-bgc" },
			{ id: "2025-05-uk-bgc" },
			{ id: "1997-uk" },
		];
		expect(
			newestBoundaryRelease(releases, { onOrBefore: "2024-05" })?.id,
		).toBe("2024-05-uk-bgc");
		expect(
			newestBoundaryRelease(releases, { onOrBefore: "2024-04" })?.id,
		).toBe("2023-12-uk-bgc");
		expect(
			newestBoundaryRelease(releases, { onOrBefore: "2023-11" }),
		).toBeUndefined();
	});

	it("passes over a deprecated release unless told to include it", () => {
		const releases = [
			{ id: "2001-12-ew-bgc-v2" },
			{ id: "2001-12-ew-bgc-v3", deprecation },
		];
		expect(newestBoundaryRelease(releases)?.id).toBe("2001-12-ew-bgc-v2");
		expect(
			newestBoundaryRelease(releases, { includeDeprecated: true })?.id,
		).toBe("2001-12-ew-bgc-v3");
		expect(
			newestBoundaryRelease([{ id: "2001-12-ew-bgc", deprecation }]),
		).toBeUndefined();
	});

	it("never chooses a planned release, however late it is dated", () => {
		const releases = [
			{ id: "2026-05-uk-bgc" },
			{ id: "2027-04-en-planned", status: "planned" },
		];
		expect(newestBoundaryRelease(releases)?.id).toBe("2026-05-uk-bgc");
		expect(
			newestBoundaryRelease(releases, { includeDeprecated: true })?.id,
		).toBe("2026-05-uk-bgc");
		expect(
			newestBoundaryRelease(releases, { onOrBefore: "9999-12" })?.id,
		).toBe("2026-05-uk-bgc");
		expect(newestBoundaryRelease([releases[1]!])).toBeUndefined();
	});

	it("returns undefined for no releases", () => {
		expect(newestBoundaryRelease([])).toBeUndefined();
	});
});

describe("boundary release order", () => {
	it("sorts newest first as the exact reverse of oldest first", () => {
		const releases = [
			{ id: "2024-05-uk-bgc" },
			{ id: "2026-05-uk-bgc" },
			{ id: "2025-05-uk-bgc-v2" },
			{ id: "2025-05-uk-bgc" },
		];
		expect([...releases].sort(compareBoundaryReleasesNewestFirst)).toEqual(
			[...releases].sort(compareBoundaryReleases).reverse(),
		);
	});

	it("selects every release but a deprecated one by default", () => {
		expect(isSelectableBoundaryRelease({ id: "2026-05-uk-bgc" })).toBe(
			true,
		);
		expect(
			isSelectableBoundaryRelease({ id: "2001-12-ew-bgc", deprecation }),
		).toBe(false);
		expect(
			isSelectableBoundaryRelease(
				{ id: "2001-12-ew-bgc", deprecation },
				{ includeDeprecated: true },
			),
		).toBe(true);
	});

	it("never selects a planned release, even with deprecated ones let in", () => {
		const planned = { id: "2027-04-en-planned", status: "planned" };
		expect(isPlannedBoundaryRelease(planned)).toBe(true);
		const published: { id: string; status?: string } = {
			id: "2026-05-uk-bgc",
		};
		expect(isPlannedBoundaryRelease(published)).toBe(false);
		expect(isSelectableBoundaryRelease(planned)).toBe(false);
		expect(
			isSelectableBoundaryRelease(planned, { includeDeprecated: true }),
		).toBe(false);
	});
});
