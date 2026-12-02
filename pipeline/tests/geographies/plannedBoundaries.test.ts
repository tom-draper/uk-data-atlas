import { describe, expect, test } from "vitest";
import {
	PLANNED_AREA_CODE_PREFIX,
	PLANNED_BOUNDARY_RELEASES,
	isSelectableBoundaryRelease,
} from "@uk-data-atlas/geography";
import { createAreaLookup } from "@uk-data-atlas/areas";
import {
	plannedAreaArtifact,
	plannedBoundaryRelease,
	plannedCrosswalkArtifact,
	plannedCrosswalkArtifacts,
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

	describe("the crosswalk from the published release", () => {
		const published = (codes: readonly string[]) => ({
			schemaVersion: 1 as const,
			geography: "localAuthority",
			boundaryRelease: "2026-05-uk-bgc",
			codeProperty: "code",
			nameProperty: "name",
			contentHash: "sha256:0",
			areas: codes.map((code) => ({ code, name: `District ${code}` })),
		});
		const members = surrey.areas.flatMap(({ members }) => members);
		const lookup = createAreaLookup([
			published([...members, "E06000001"]),
			plannedAreaArtifact(surrey),
		]);

		test("maps each member whole to its new council, and nothing else", () => {
			const artifact = plannedCrosswalkArtifact(surrey, lookup);
			expect(artifact).toMatchObject({
				id: "local-authority-2026-05-uk-bgc-to-local-authority-2027-04-en-planned-official-lookup",
				method: "official-lookup",
				weighting: { status: "not-applicable" },
				from: {
					geography: "localAuthority",
					boundaryRelease: "2026-05-uk-bgc",
				},
				to: {
					geography: "localAuthority",
					boundaryRelease: "2027-04-en-planned",
				},
				provenance: { input: surrey.legislation.url },
				validation: {
					endpoints: {
						from: { status: "verified", referencedCodeCount: 11 },
						to: { status: "verified", referencedCodeCount: 2 },
					},
					changes: { merged: 11, split: 0, unchanged: 0, complex: 0 },
				},
			});
			expect(artifact.records.map(({ source }) => source.code)).toEqual(
				[...members].sort(),
			);
			for (const record of artifact.records) {
				expect(record.targets).toHaveLength(1);
				expect(record.targets[0]!.change).toBe("merged");
			}
			expect(
				artifact.records.find(
					({ source }) => source.code === "E07000209",
				),
			).toMatchObject({
				source: { labels: ["District E07000209"] },
				targets: [
					{ code: "PLANNED-WEST-SURREY", labels: ["West Surrey"] },
				],
			});
		});

		test("fails when a member is missing from the published release", () => {
			const short = createAreaLookup([
				published(members.slice(1)),
				plannedAreaArtifact(surrey),
			]);
			expect(() => plannedCrosswalkArtifact(surrey, short)).toThrow(
				/absent from localAuthority\/2026-05-uk-bgc: E07000207/,
			);
		});

		test("is built only where both releases were compiled", () => {
			expect(plannedCrosswalkArtifacts(lookup)).toHaveLength(1);
			expect(
				plannedCrosswalkArtifacts(
					createAreaLookup([published(members)]),
				),
			).toEqual([]);
		});
	});
});
