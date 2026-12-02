import { sha256 } from "@uk-data-atlas/artifacts";
import type { AreaLookup, AreaReleaseArtifact } from "@uk-data-atlas/areas";
import type { BoundaryRelease } from "@uk-data-atlas/catalogue";
import {
	PLANNED_BOUNDARY_RELEASES,
	releaseKey,
	type PlannedBoundaryRelease,
} from "@uk-data-atlas/geography";
import {
	validateEndpoint,
	type PropertyCrosswalkArtifact,
} from "@uk-data-atlas/relationships";

/**
 * The planned releases whose published release is registered, so a build
 * without that release (a fixture, a partial download) declares none.
 */
export const registeredPlannedReleases = (
	registered: readonly { geography: string; id: string }[],
	declared: readonly PlannedBoundaryRelease[] = PLANNED_BOUNDARY_RELEASES,
): PlannedBoundaryRelease[] =>
	declared.filter((planned) =>
		registered.some(
			(release) =>
				release.geography === planned.geography &&
				release.id === planned.basedOn,
		),
	);

/** A planned release as the registry holds it: dated, cited and marked planned. */
export const plannedBoundaryRelease = (
	planned: PlannedBoundaryRelease,
): BoundaryRelease => ({
	id: planned.id,
	geography: planned.geography,
	title: planned.title,
	description: planned.description,
	temporalCoverage: planned.temporalCoverage,
	coverage: { countries: [...planned.countries].sort() },
	source: {
		publisher: "legislation.gov.uk",
		url: planned.legislation.url,
		licence: {
			name: "Open Government Licence v3.0",
			url: "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
		},
	},
	metadataHash: sha256(JSON.stringify(planned)),
	status: "planned",
	legislation: planned.legislation,
});

/** The area artifact of a planned release: its new areas, by provisional code. */
export const plannedAreaArtifact = (
	planned: PlannedBoundaryRelease,
): AreaReleaseArtifact => {
	const content = {
		schemaVersion: 1 as const,
		geography: planned.geography,
		boundaryRelease: planned.id,
		codeProperty: "code",
		nameProperty: "name",
		areas: planned.areas.map(({ code, name }) => ({ code, name })),
	};
	return { ...content, contentHash: sha256(JSON.stringify(content)) };
};

const crosswalkGeographySlug = (geography: string) =>
	geography === "localAuthority" ? "local-authority" : geography;

/** The id of the crosswalk from a planned release's published release to it. */
export const plannedCrosswalkId = (planned: PlannedBoundaryRelease) => {
	const geography = crosswalkGeographySlug(planned.geography);
	return `${geography}-${planned.basedOn}-to-${geography}-${planned.id}-official-lookup`;
};

/**
 * The exact crosswalk the order itself gives: each merged area of the
 * published release to the one new area it becomes, whole (weight 1). Areas
 * the order leaves alone are not listed, since the planned release does not
 * hold them. Its endpoints are checked against the compiled areas, so a
 * member missing from the published release fails the build.
 */
export const plannedCrosswalkArtifact = (
	planned: PlannedBoundaryRelease,
	areaLookup: AreaLookup,
): PropertyCrosswalkArtifact => {
	const id = plannedCrosswalkId(planned);
	const from = {
		geography: planned.geography,
		boundaryRelease: planned.basedOn,
	};
	const to = { geography: planned.geography, boundaryRelease: planned.id };
	const published = areaLookup.get(
		releaseKey(from.geography, from.boundaryRelease),
	);
	const labels = (code: string) => {
		const area = published?.get(code);
		return area ? [area.name, ...(area.aliases ?? [])] : [code];
	};
	const records = planned.areas
		.flatMap((area) =>
			area.members.map((member) => ({
				source: { code: member, labels: labels(member) },
				targets: [
					{
						code: area.code,
						labels: [area.name],
						change: "merged" as const,
					},
				],
			})),
		)
		.sort((left, right) =>
			left.source.code.localeCompare(right.source.code),
		);
	const artifact: Omit<PropertyCrosswalkArtifact, "contentHash"> = {
		schemaVersion: 1,
		id,
		method: "official-lookup",
		quality: "publisher-supplied",
		weighting: { status: "not-applicable" },
		from,
		to,
		provenance: {
			input: planned.legislation.url,
			inputHash: sha256(JSON.stringify(planned)),
		},
		validation: {
			sourceNameConflicts: [],
			endpoints: {
				from: validateEndpoint(
					id,
					"from",
					from,
					new Set(records.map(({ source }) => source.code)),
					areaLookup,
				),
				to: validateEndpoint(
					id,
					"to",
					to,
					new Set(planned.areas.map(({ code }) => code)),
					areaLookup,
				),
			},
			changes: {
				unchanged: 0,
				split: 0,
				merged: records.length,
				complex: 0,
			},
		},
		records,
	};
	return { ...artifact, contentHash: sha256(JSON.stringify(artifact)) };
};

/** The crosswalks of the planned releases whose areas were compiled. */
export const plannedCrosswalkArtifacts = (
	areaLookup: AreaLookup,
	declared: readonly PlannedBoundaryRelease[] = PLANNED_BOUNDARY_RELEASES,
): PropertyCrosswalkArtifact[] =>
	declared
		.filter(
			(planned) =>
				areaLookup.has(
					releaseKey(planned.geography, planned.basedOn),
				) && areaLookup.has(releaseKey(planned.geography, planned.id)),
		)
		.map((planned) => plannedCrosswalkArtifact(planned, areaLookup));
