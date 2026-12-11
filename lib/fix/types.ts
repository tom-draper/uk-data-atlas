/**
 * The parts of the API's responses the fix page reads. They mirror
 * `services/api/openapi.yaml` for `/areas:validate`, `/boundary-releases`,
 * `/areas/{geography}/{release}/{code}/history` and the crosswalk routes, and name only the fields the
 * page uses.
 */

export interface ReleaseRef {
	geography: string;
	boundaryRelease: string;
}

export type CodeStatus =
	| "valid"
	| "superseded"
	| "not-yet-current"
	| "absent-from-release"
	| "other-geography"
	| "unknown"
	| "malformed-code";

export type NameStatus = "matched" | "ambiguous" | "unmatched";

export type ValueStatus = CodeStatus | NameStatus;

export interface ValidatedArea {
	id: string;
	code: string;
	name: string;
}

export interface ValidatedValue {
	index: number;
	value: string;
	kind: "code" | "name";
	status: ValueStatus;
	area?: ValidatedArea;
	normalised?: string[];
	duplicateOf?: number;
	detail?: string;
	presentIn?: { boundaryRelease: string; name: string }[];
	heldBy?: { geography: string; boundaryReleases: string[] }[];
	candidates?: (ValidatedArea & { match?: string })[];
	matchesIn?: { boundaryRelease: string }[];
	parent?: { value: string; area?: ValidatedArea };
}

export interface ValidationSummary {
	valueCount: number;
	byStatus: Partial<Record<ValueStatus, number>>;
	duplicateCount: number;
	normalisedCount: number;
	joinable: boolean;
}

export interface ValidationManifest {
	atlasRelease?: string;
	input?: { sha256?: string };
}

/** `/areas:validate` with no release: the API ranks releases itself. */
export interface InferredValidation {
	likely?: ReleaseRef & {
		resolved: number;
		summary: ValidationSummary;
		tiedWith?: ReleaseRef[];
	};
	values: ValidatedValue[];
	verdict: string;
	manifest?: ValidationManifest;
}

/** `/areas:validate` against one exact release. */
export interface ExactValidation extends ReleaseRef {
	summary: ValidationSummary;
	values: ValidatedValue[];
	manifest?: ValidationManifest;
}

export interface BoundaryRelease {
	id: string;
	geography: string;
	title: string;
	coverage?: { countries?: string[] };
	/** Dates a release whose id gives only a year. */
	temporalCoverage?: string;
	deprecation?: { deprecated: string; replacedBy: string; reason: string };
	/** `planned` for areas fixed by a made order but not yet published. */
	status?: "planned";
}

export interface LineageEntry {
	relation: string;
	depth: number;
	from: string;
	counterpart: {
		id: string;
		geography: string;
		boundaryRelease: string;
		code: string;
		labels?: string[];
	};
}

export interface AreaHistory {
	id: string;
	lineage: LineageEntry[];
}

/** `/areas/{geography}/{release}/{code}/parents`, the areas holding one area. */
export interface AreaParents {
	code: string;
	relationships: {
		relation: string;
		counterpart: { geography: string; code: string; labels?: string[] };
	}[];
}

/** One entry of `/crosswalks`. */
export interface Crosswalk {
	id: string;
	from: ReleaseRef;
	to: ReleaseRef;
	method: string;
	/** Weights published for splitting an area's counts, if any. */
	weighting?: { status: string; basis?: "area" | "population" };
	/** The published artifact, which `/lookups` names as its source. */
	artifact: string;
}

/** `/crosswalks/{id}:convert`, one column of counts on the target geography. */
export interface ConvertedCounts {
	from: ReleaseRef;
	to: ReleaseRef;
	method: "exact" | "area-weighted" | "population-weighted";
	coverage: {
		crosswalkSourceAreas: number;
		sourceAreasSupplied: number;
		targetsComplete: number;
		targetsPartial: number;
		targetsNotReached: number;
	};
	inputTotal: number;
	outputTotal: number;
	records: {
		areaCode: string;
		value: number;
		inputAreaCount: number;
		coverage: {
			status: "complete" | "partial";
			sourceCount: number;
			suppliedSourceCount: number;
		};
	}[];
	note: string;
}

/** One entry of `/lookups`, a whole table to download. */
export interface BulkLookup {
	id: string;
	kind: string;
	source: { artifact: string };
	formats: { csv?: { href: string; bytes: number } };
}

/** The areas a postcode or point falls in, for one geography. */
export interface AreaResult {
	geography: string;
	boundaryRelease?: string;
	/** "matched", "no-match", "outside-coverage", "geometry-unavailable", … */
	status: string;
	detail?: string;
	matches: {
		id: string;
		code: string;
		name: string;
		nearBoundary: boolean;
	}[];
}

/** One postcode of `/postcodes:batch`, compact view. */
export interface PostcodeEntry {
	index: number;
	input: string;
	status: "placed" | "not-placed" | "invalid" | "not-found" | "not-served";
	detail?: string;
	postcode?: {
		postcode: string;
		status: "live" | "terminated";
		terminated?: string;
		country: string;
	};
	point?: { lng: number; lat: number };
	results?: AreaResult[];
}

/** One point of `/areas:containsBatch`. */
export interface PointEntry {
	index: number;
	point: { lng: number; lat: number };
	/** The UK nation the point is in, or null outside the UK. */
	country: { code: string | null };
	results: AreaResult[];
}

/** `/areas:containsBatch`. */
export interface PointBatch {
	releases: ReleaseRef[];
	points: PointEntry[];
}

/** `/postcodes:batch`, compact view. */
export interface PostcodeBatch {
	date: string;
	releases: ReleaseRef[];
	postcodes: PostcodeEntry[];
	source: { title: string; edition: string; attribution: string[] };
}

/** A join answered as GeoJSON: one feature per joined area. */
export interface JoinedCollection {
	type: "FeatureCollection";
	name?: string;
	attribution?: string;
	atlasRelease?: string;
	features: {
		type: "Feature";
		id?: number;
		properties: { code: string; name: string; value: unknown };
		geometry: unknown;
	}[];
}

/** A published measure, as `/measures` lists it, with only what /fix reads. */
export interface Measure {
	id: string;
	label: string;
	unit?: string;
	valueKind?: string;
	series: {
		/** Dimension id to member, empty for a measure with no breakdowns. */
		dimensions: Record<string, string>;
		label: string;
		sources: {
			periods: string[];
			sourceGeography: { type: string; codeYear?: number };
		}[];
	}[];
}

export interface MeasureRecord {
	areaCode: string;
	value: unknown;
}
