import type { BoundaryReleaseDeprecation } from "./boundaryReleaseDeprecations.ts";

export type BoundarySource = {
	publisher: string;
	url: string;
	retrievedAt?: string;
	licence: {
		name: string;
		url?: string;
	};
};

/**
 * The legal instrument a planned release is drawn from: an order that has been
 * made, cited by its statutory instrument number and its legislation.gov.uk
 * page, and the date the new areas come into being.
 */
export type BoundaryLegislation = {
	title: string;
	/** The statutory instrument number, as `2026/264`. */
	instrument: string;
	url: string;
	/** The date the order was made, as `YYYY-MM-DD`. */
	made: string;
	/** The date the areas it creates take effect, as `YYYY-MM-DD`. */
	effective: string;
};

/**
 * `planned`: the areas are fixed by a made order but not yet published by the
 * statistical publisher. A planned release is never chosen as the current,
 * latest or default release; it is only reached by naming it.
 */
export type BoundaryReleaseStatus = "planned";

/** A verified inclusive interval for a specified use, not a guessed snapshot span. */
export type BoundaryValidity = {
	purpose: "election_poll";
	validFrom: string;
	validTo: string;
	sourceUrl: string;
	note: string;
};

export type BoundaryRelease = {
	id: string;
	geography: string;
	title: string;
	description?: string;
	temporalCoverage?: string;
	validity?: BoundaryValidity[];
	coverage: {
		countries: string[];
	};
	source: BoundarySource;
	metadataHash: string;
	/** Present when the release is superseded and due to be retired. */
	deprecation?: BoundaryReleaseDeprecation;
	/** Absent for a published release. */
	status?: BoundaryReleaseStatus;
	/** The order a planned release is drawn from. */
	legislation?: BoundaryLegislation;
};

export type BoundaryRegistry = {
	schemaVersion: 1;
	contentHash: string;
	releases: BoundaryRelease[];
};
