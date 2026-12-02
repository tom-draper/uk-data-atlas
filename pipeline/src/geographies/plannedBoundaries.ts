import { sha256 } from "@uk-data-atlas/artifacts";
import type { AreaReleaseArtifact } from "@uk-data-atlas/areas";
import type { BoundaryRelease } from "@uk-data-atlas/catalogue";
import {
	PLANNED_BOUNDARY_RELEASES,
	type PlannedBoundaryRelease,
} from "@uk-data-atlas/geography";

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
