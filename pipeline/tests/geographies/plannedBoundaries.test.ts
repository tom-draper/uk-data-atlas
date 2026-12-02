import { describe, expect, test } from "vitest";
import {
	PLANNED_AREA_CODE_PREFIX,
	PLANNED_BOUNDARY_RELEASES,
	isSelectableBoundaryRelease,
} from "@uk-data-atlas/geography";
import {
	plannedAreaArtifact,
	plannedBoundaryRelease,
	registeredPlannedReleases,
} from "../../src/geographies/plannedBoundaries.ts";
import { releaseReferencePeriod } from "../../src/storage/boundaryReleaseTables.ts";

const surrey = PLANNED_BOUNDARY_RELEASES.find(
	(release) => release.id === "2027-04-en-planned",
)!;

describe("planned boundary releases", () => {
	test("cites a made order on legislation.gov.uk", () => {
		expect(surrey.legislation).toMatchObject({
			instrument: "2026/264",
			url: "https://www.legislation.gov.uk/uksi/2026/264/contents/made",
			effective: "2027-04-01",
		});
		expect(surrey.temporalCoverage).toBe(
			surrey.legislation.effective!.slice(0, 7),
		);
	});

	test("gives each area a provisional code that cannot be a GSS code", () => {
		for (const release of PLANNED_BOUNDARY_RELEASES)
			for (const { code } of release.areas) {
				expect(code.startsWith(PLANNED_AREA_CODE_PREFIX)).toBe(true);
				expect(code).not.toMatch(/^[EKNSW]\d{8}$/);
			}
	});

	test("merges each published district into at most one new area", () => {
		for (const release of PLANNED_BOUNDARY_RELEASES) {
			const members = release.areas.flatMap(({ members }) => members);
			expect(new Set(members).size).toBe(members.length);
		}
		expect(surrey.areas.map(({ members }) => members.length)).toEqual([
			5, 6,
		]);
	});

	test("is declared only when the release it merges is registered", () => {
		expect(registeredPlannedReleases([])).toEqual([]);
		expect(
			registeredPlannedReleases([
				{ geography: "ward", id: "2026-05-uk-bgc" },
			]),
		).toEqual([]);
		expect(
			registeredPlannedReleases([
				{ geography: "localAuthority", id: "2026-05-uk-bgc" },
			]).map(({ id }) => id),
		).toEqual(["2027-04-en-planned"]);
	});

	test("registers as planned, cited and never selectable", () => {
		const release = plannedBoundaryRelease(surrey);
		expect(release).toMatchObject({
			id: "2027-04-en-planned",
			geography: "localAuthority",
			status: "planned",
			legislation: { instrument: "2026/264" },
			source: { publisher: "legislation.gov.uk" },
			coverage: { countries: ["GB-ENG"] },
		});
		expect(isSelectableBoundaryRelease(release)).toBe(false);
		expect(
			isSelectableBoundaryRelease(release, { includeDeprecated: true }),
		).toBe(false);
		expect(releaseReferencePeriod(release)).toEqual({
			year: 2027,
			month: 4,
		});
	});

	test("lists only the new areas, by provisional code", () => {
		const artifact = plannedAreaArtifact(surrey);
		expect(artifact).toMatchObject({
			geography: "localAuthority",
			boundaryRelease: "2027-04-en-planned",
			areas: [
				{ code: "PLANNED-EAST-SURREY", name: "East Surrey" },
				{ code: "PLANNED-WEST-SURREY", name: "West Surrey" },
			],
		});
		expect(artifact.contentHash).toMatch(/^sha256:[0-9a-f]{64}$/);
	});
});
