import type { BoundaryLegislation } from "./boundaryRegistry.ts";

/**
 * A new area a made order creates, as the union of the areas of a published
 * release it merges. Its code is provisional: the atlas's own, never an ONS
 * GSS code, until the publisher assigns one.
 */
export type PlannedArea = {
	code: string;
	name: string;
	/** The codes, in the `basedOn` release, of the areas it is made from. */
	members: readonly string[];
};

/**
 * Boundaries a made order fixes before the statistical publisher has released
 * them. A planned release is never the current, latest or default release
 * (see `isSelectableBoundaryRelease`); it is reached only by naming it. It
 * holds only the areas the order creates. See docs/planned-boundaries.md,
 * which also says how to retire one when the publisher's release arrives.
 */
export type PlannedBoundaryRelease = {
	geography: string;
	id: string;
	title: string;
	description: string;
	/** The month the order takes effect, as `YYYY-MM`. */
	temporalCoverage: string;
	countries: readonly string[];
	legislation: BoundaryLegislation;
	/** The published release of the same geography whose areas are merged. */
	basedOn: string;
	areas: readonly PlannedArea[];
};

/** Provisional codes start with this, so they can never be read as GSS codes. */
export const PLANNED_AREA_CODE_PREFIX = "PLANNED-";

export const PLANNED_BOUNDARY_RELEASES: readonly PlannedBoundaryRelease[] = [
	{
		geography: "localAuthority",
		id: "2027-04-en-planned",
		title: "Local authority districts, planned April 2027 (Surrey)",
		description:
			"The two unitary councils the Surrey (Structural Changes) Order 2026 (SI 2026/264) creates on 1 April 2027, each the union of the May 2026 districts the order names. Planned: not yet published by ONS, so it holds only the two new councils and is never chosen as the current release.",
		temporalCoverage: "2027-04",
		countries: ["GB-ENG"],
		legislation: {
			title: "The Surrey (Structural Changes) Order 2026",
			instrument: "2026/264",
			url: "https://www.legislation.gov.uk/uksi/2026/264/contents/made",
			made: "2026-03-09",
			effective: "2027-04-01",
		},
		basedOn: "2026-05-uk-bgc",
		areas: [
			{
				// Article 4, from the districts article 2 lists.
				code: "PLANNED-EAST-SURREY",
				name: "East Surrey",
				members: [
					"E07000207", // Elmbridge
					"E07000208", // Epsom and Ewell
					"E07000210", // Mole Valley
					"E07000211", // Reigate and Banstead
					"E07000215", // Tandridge
				],
			},
			{
				// Article 5, from the districts article 2 lists.
				code: "PLANNED-WEST-SURREY",
				name: "West Surrey",
				members: [
					"E07000209", // Guildford
					"E07000212", // Runnymede
					"E07000213", // Spelthorne
					"E07000214", // Surrey Heath
					"E07000216", // Waverley
					"E07000217", // Woking
				],
			},
		],
	},
];

/**
 * Whether a geography's release is one of the planned releases. Indexes built
 * from the area inventory (places, area search) skip these, so a planned area
 * is reached only by naming its release, never found by searching.
 */
export const isPlannedRelease = (
	geography: string,
	id: string,
	declared: readonly PlannedBoundaryRelease[] = PLANNED_BOUNDARY_RELEASES,
): boolean =>
	declared.some(
		(release) => release.geography === geography && release.id === id,
	);
