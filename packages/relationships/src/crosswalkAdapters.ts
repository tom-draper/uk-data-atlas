import { isGeographyKind, type GeographyKind } from "@uk-data-atlas/geography";

export type CrosswalkSideAdapter = {
	geography: GeographyKind;
	boundaryRelease: string;
	codeProperty: string;
	nameProperty: string;
	aliasProperty?: string;
};

import type {
	CrosswalkMethod,
	CrosswalkQuality,
	PropertyRelationshipPurpose,
	AreaOverlapWeighting,
	PopulationOverlapWeighting,
	PostcodeOverlapWeighting,
	CrosswalkWeighting,
} from "./crosswalkInventory.ts";
export type {
	CrosswalkMethod,
	CrosswalkQuality,
	PropertyRelationshipPurpose,
	AreaOverlapWeighting,
	PopulationOverlapWeighting,
	PostcodeOverlapWeighting,
	CrosswalkWeighting,
} from "./crosswalkInventory.ts";

// Property adapters read an explicit source/target code pair from each
// feature of one published file.
export type PropertyCrosswalkAdapter = {
	id: string;
	input: string;
	method: "official-lookup" | "clean-containment";
	/** Derived when the Atlas builds the lookup itself, e.g. ceremonial counties. */
	quality: "publisher-supplied" | "derived";
	/**
	 * A publisher lookup can describe historical identity or administrative
	 * membership. Official lookups default to identity for compatibility.
	 */
	relationshipPurpose?: PropertyRelationshipPurpose;
	weighting: { status: "not-provided" } | { status: "not-applicable" };
	from: CrosswalkSideAdapter;
	to: CrosswalkSideAdapter;
	/**
	 * The column holding ONS's change indicator for each pair, as its code
	 * change lookups publish it: U unchanged, S split, M merged, X complex.
	 */
	changeProperty?: string;
	/**
	 * The Code History Database is a single nationwide, multi-year source.
	 * Keep only pairs that exist in the releases this adapter declares, so one
	 * source can safely provide a separate, release-specific history lookup.
	 */
	filterToEndpoints?: boolean;
	/** Reviewed fixes for a publisher-supplied target code in a property lookup. */
	targetCodeCorrections?: Record<
		string,
		{
			publishedTargetCode: string;
			correctedTargetCode: string;
			reason: string;
		}
	>;
};

// Area-overlap adapters intersect two compiled releases' geometries, read
// from the geometry source registry rather than declared here.
export type AreaOverlapCrosswalkAdapter = {
	id: string;
	method: "area-overlap";
	quality: "derived";
	weighting: AreaOverlapWeighting;
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
	/** Limit a derived relationship to an explicit, documented source code set. */
	sourceCodePattern?: string;
	sliverWidthM: number;
	/**
	 * The share of every target which must be covered. Defaults to
	 * `minimumCoverage`, preserving full-footprint conversion crosswalks.
	 * Set to zero only for a deliberately partial spatial relationship.
	 */
	minimumTargetCoverage?: number;
	/**
	 * Individually reviewed intersections to omit when independently
	 * generalised boundaries cannot distinguish a tiny overlap from border
	 * noise. Each source-code/target-code pair carries its published reason.
	 */
	excludedPairs?: Record<string, Record<string, string>>;
	/**
	 * Individually reviewed intersections inside the sliver rule's
	 * indeterminate band that are real overlaps, published as such. Each
	 * source-code/target-code pair carries its published reason.
	 */
	includedPairs?: Record<string, Record<string, string>>;
	/**
	 * One decision for every pair inside the sliver rule's indeterminate
	 * band, for geographies whose edges are not drawn to the targets' borders
	 * and so cross them by any width. Pairs under half the sliver width stay
	 * slivers. Carries its published reason.
	 */
	indeterminatePairs?: IndeterminatePairs;
	/**
	 * Individually reviewed sources held to a lower coverage than
	 * `minimumCoverage`, such as an area whose outline takes in estuary the
	 * targets' coastline leaves out. Each carries its published reason.
	 */
	coverageExceptions?: Record<string, CoverageException>;
	minimumCoverage: number;
};

export type CoverageException = { minimumCoverage: number; reason: string };

export type IndeterminatePairs = { decision: "overlap"; reason: string };

// Extent continuity adapters pair the codes two releases of one geography
// share, and publish a pair as identity only where its two geometries differ
// by no more than generalisation slivers.
export type ExtentContinuityCrosswalkAdapter = {
	id: string;
	method: "extent-continuity";
	quality: "derived";
	relationshipPurpose: "identity";
	weighting: { status: "not-applicable" };
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
	/**
	 * The sliver width, as area-overlap adapters declare it: a pair is
	 * identity while its widest difference is under half of it.
	 */
	sliverWidthM: number;
	/**
	 * Codes the publisher reissued without moving any boundary, such as the
	 * NUTS codes ONS reissued as ITL codes in 2021. Each source code is
	 * compared with its declared successor under the same-code rule rather
	 * than paired by shape. A code `codes` names takes that successor; any
	 * other starting with `prefix.from` takes `prefix.to` in its place.
	 */
	reissuedCodes?: ExtentContinuityReissuedCodes;
};

export type ExtentContinuityReissuedCodes = {
	/** Where the publisher documents the change. */
	reason: string;
	prefix?: { from: string; to: string };
	codes?: Record<string, string>;
};

/** The code a source code was reissued as, or the code itself. */
export const reissuedSuccessor = (
	reissued: ExtentContinuityReissuedCodes | undefined,
	code: string,
) => {
	if (!reissued) return code;
	const named = reissued.codes?.[code];
	if (named !== undefined) return named;
	const { prefix } = reissued;
	return prefix && code.startsWith(prefix.from)
		? prefix.to + code.slice(prefix.from.length)
		: code;
};

// Population-overlap adapters reweight the pairs a published area-overlap
// crosswalk established, by the population of building blocks in each pair.
export type PopulationOverlapCrosswalkAdapter = {
	id: string;
	method: "population-overlap";
	quality: "derived";
	weighting: PopulationOverlapWeighting;
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
	/** The area-overlap crosswalk whose source/target pairs are reweighted. */
	pairs: string;
	/** Limit the sources to those the building blocks cover. */
	sourceCodePattern?: string;
	/** A CSV under data/ with one population count per building block. */
	population: { input: string; codeColumn: string; valueColumn: string };
	/** Share of each source's population the kept pairs must hold. */
	minimumCoverage: number;
};

// Postcode-overlap adapters weigh a conversion between two releases from the
// atoms (postcodes, and output areas without one) placed in both: every pair
// of areas that share people becomes an edge, so a ward that straddles two
// constituencies reaches both. A best-fit crosswalk stays the one-to-one
// lookup (which constituency is this ward in); this is the one to convert
// counts with.
export type PostcodeOverlapCrosswalkAdapter = {
	id: string;
	method: "postcode-overlap";
	quality: "derived";
	weighting: PostcodeOverlapWeighting;
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
};

// Geometric-containment adapters establish a hierarchy from the geometry of
// two releases, where no publisher lookup carries it.
export type GeometricContainmentCrosswalkAdapter = {
	id: string;
	method: "geometric-containment";
	quality: "derived";
	relationshipPurpose: "membership";
	weighting: { status: "not-applicable" };
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
	/** A child reaching further than half of this beyond its parent is not within it. */
	sliverWidthM: number;
};

// Best-fit adapters name, for each child of one release, the one parent of
// another holding most of its area, where the two do not nest: a ward and the
// constituency it mostly lies in. The claim is a best fit, not membership, so
// a child that straddles keeps its place and says so rather than failing.
export type BestFitCrosswalkAdapter = {
	id: string;
	method: "best-fit";
	quality: "derived";
	weighting: { status: "not-applicable" };
	from: { geography: GeographyKind; boundaryRelease: string };
	to: { geography: GeographyKind; boundaryRelease: string };
	/** A child reaching no further than half of this beyond its parent is within it. */
	sliverWidthM: number;
};

export type CrosswalkAdapter =
	| PropertyCrosswalkAdapter
	| AreaOverlapCrosswalkAdapter
	| PopulationOverlapCrosswalkAdapter
	| PostcodeOverlapCrosswalkAdapter
	| GeometricContainmentCrosswalkAdapter
	| BestFitCrosswalkAdapter
	| ExtentContinuityCrosswalkAdapter;

const PROPERTY_METHODS = ["official-lookup", "clean-containment"] as const;
const PROPERTY_WEIGHTING_STATUSES = ["not-provided", "not-applicable"] as const;
const PROPERTY_RELATIONSHIP_PURPOSES = ["identity", "membership"] as const;

const isOneOf = <Values extends readonly string[]>(
	values: Values,
	value: unknown,
): value is Values[number] =>
	typeof value === "string" &&
	values.some((candidate) => candidate === value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

/** Source code to target code to the published reason for the review. */
const isReviewedPairs = (pairs: unknown) =>
	pairs === undefined ||
	(isRecord(pairs) &&
		Object.values(pairs).every(
			(targets) =>
				isRecord(targets) &&
				Object.values(targets).every(
					(reason) =>
						typeof reason === "string" && reason.trim().length > 0,
				),
		));

const hasStrings = (value: unknown, keys: string[]) =>
	isRecord(value) && keys.every((key) => typeof value[key] === "string");

const hasEndpoint = (
	value: unknown,
): value is { geography: GeographyKind; boundaryRelease: string } =>
	isRecord(value) &&
	isGeographyKind(value.geography) &&
	typeof value.boundaryRelease === "string";

const validSide = (side: unknown): side is CrosswalkSideAdapter =>
	isRecord(side) &&
	isGeographyKind(side.geography) &&
	typeof side.boundaryRelease === "string" &&
	typeof side.codeProperty === "string" &&
	typeof side.nameProperty === "string" &&
	(side.aliasProperty === undefined ||
		typeof side.aliasProperty === "string");

const validPropertyAdapter = (
	adapter: Record<string, unknown>,
): adapter is PropertyCrosswalkAdapter =>
	typeof adapter.input === "string" &&
	isOneOf(PROPERTY_METHODS, adapter.method) &&
	(adapter.quality === "publisher-supplied" ||
		(adapter.quality === "derived" &&
			adapter.method === "clean-containment")) &&
	(adapter.relationshipPurpose === undefined ||
		isOneOf(PROPERTY_RELATIONSHIP_PURPOSES, adapter.relationshipPurpose)) &&
	isRecord(adapter.weighting) &&
	isOneOf(PROPERTY_WEIGHTING_STATUSES, adapter.weighting.status) &&
	(adapter.changeProperty === undefined ||
		typeof adapter.changeProperty === "string") &&
	(adapter.filterToEndpoints === undefined ||
		typeof adapter.filterToEndpoints === "boolean") &&
	(adapter.targetCodeCorrections === undefined ||
		(isRecord(adapter.targetCodeCorrections) &&
			Object.values(adapter.targetCodeCorrections).every(
				(correction) =>
					isRecord(correction) &&
					typeof correction.publishedTargetCode === "string" &&
					typeof correction.correctedTargetCode === "string" &&
					typeof correction.reason === "string" &&
					correction.reason.trim().length > 0,
			))) &&
	validSide(adapter.from) &&
	validSide(adapter.to);

const validAreaOverlapAdapter = (
	adapter: Record<string, unknown>,
): adapter is AreaOverlapCrosswalkAdapter =>
	adapter.method === "area-overlap" &&
	adapter.quality === "derived" &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "provided" &&
	adapter.weighting.basis === "area" &&
	adapter.weighting.normalisation === "per-source" &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	(adapter.sourceCodePattern === undefined ||
		typeof adapter.sourceCodePattern === "string") &&
	typeof adapter.sliverWidthM === "number" &&
	adapter.sliverWidthM > 0 &&
	(adapter.minimumTargetCoverage === undefined ||
		(typeof adapter.minimumTargetCoverage === "number" &&
			adapter.minimumTargetCoverage >= 0 &&
			adapter.minimumTargetCoverage <= 1)) &&
	isReviewedPairs(adapter.excludedPairs) &&
	isReviewedPairs(adapter.includedPairs) &&
	(adapter.indeterminatePairs === undefined ||
		(adapter.includedPairs === undefined &&
			isRecord(adapter.indeterminatePairs) &&
			adapter.indeterminatePairs.decision === "overlap" &&
			typeof adapter.indeterminatePairs.reason === "string" &&
			adapter.indeterminatePairs.reason.trim().length > 0)) &&
	(adapter.coverageExceptions === undefined ||
		(isRecord(adapter.coverageExceptions) &&
			Object.values(adapter.coverageExceptions).every(
				(exception) =>
					isRecord(exception) &&
					typeof exception.minimumCoverage === "number" &&
					exception.minimumCoverage > 0 &&
					typeof adapter.minimumCoverage === "number" &&
					exception.minimumCoverage < adapter.minimumCoverage &&
					typeof exception.reason === "string" &&
					exception.reason.trim().length > 0,
			))) &&
	typeof adapter.minimumCoverage === "number" &&
	adapter.minimumCoverage > 0 &&
	adapter.minimumCoverage <= 1;

const validPopulationOverlapAdapter = (
	adapter: Record<string, unknown>,
): adapter is PopulationOverlapCrosswalkAdapter =>
	adapter.method === "population-overlap" &&
	adapter.quality === "derived" &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "provided" &&
	adapter.weighting.basis === "population" &&
	adapter.weighting.normalisation === "per-source" &&
	typeof adapter.weighting.population === "string" &&
	typeof adapter.weighting.date === "string" &&
	hasEndpoint(adapter.weighting.blocks) &&
	(adapter.weighting.minimumShare === undefined ||
		(typeof adapter.weighting.minimumShare === "number" &&
			adapter.weighting.minimumShare > 0 &&
			adapter.weighting.minimumShare < 1)) &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	typeof adapter.pairs === "string" &&
	(adapter.sourceCodePattern === undefined ||
		typeof adapter.sourceCodePattern === "string") &&
	hasStrings(adapter.population, ["input", "codeColumn", "valueColumn"]) &&
	typeof adapter.minimumCoverage === "number" &&
	adapter.minimumCoverage > 0 &&
	adapter.minimumCoverage <= 1;

const validPostcodeOverlapAdapter = (
	adapter: Record<string, unknown>,
): adapter is PostcodeOverlapCrosswalkAdapter =>
	adapter.method === "postcode-overlap" &&
	adapter.quality === "derived" &&
	adapter.relationshipPurpose === undefined &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "provided" &&
	adapter.weighting.basis === "population" &&
	adapter.weighting.normalisation === "per-source" &&
	typeof adapter.weighting.population === "string" &&
	typeof adapter.weighting.date === "string" &&
	typeof adapter.weighting.minimumShare === "number" &&
	adapter.weighting.minimumShare > 0 &&
	adapter.weighting.minimumShare < 1 &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	(adapter.from.geography !== adapter.to.geography ||
		adapter.from.boundaryRelease !== adapter.to.boundaryRelease);

const validGeometricContainmentAdapter = (
	adapter: Record<string, unknown>,
): adapter is GeometricContainmentCrosswalkAdapter =>
	adapter.method === "geometric-containment" &&
	adapter.quality === "derived" &&
	adapter.relationshipPurpose === "membership" &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "not-applicable" &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	typeof adapter.sliverWidthM === "number" &&
	adapter.sliverWidthM > 0;

const validBestFitAdapter = (
	adapter: Record<string, unknown>,
): adapter is BestFitCrosswalkAdapter =>
	adapter.method === "best-fit" &&
	adapter.quality === "derived" &&
	adapter.relationshipPurpose === undefined &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "not-applicable" &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	adapter.from.geography !== adapter.to.geography &&
	typeof adapter.sliverWidthM === "number" &&
	adapter.sliverWidthM > 0;

const validExtentContinuityAdapter = (
	adapter: Record<string, unknown>,
): adapter is ExtentContinuityCrosswalkAdapter =>
	adapter.method === "extent-continuity" &&
	adapter.quality === "derived" &&
	adapter.relationshipPurpose === "identity" &&
	isRecord(adapter.weighting) &&
	adapter.weighting.status === "not-applicable" &&
	hasEndpoint(adapter.from) &&
	hasEndpoint(adapter.to) &&
	adapter.from.geography === adapter.to.geography &&
	adapter.from.boundaryRelease !== adapter.to.boundaryRelease &&
	typeof adapter.sliverWidthM === "number" &&
	adapter.sliverWidthM > 0 &&
	(adapter.reissuedCodes === undefined ||
		validReissuedCodes(adapter.reissuedCodes));

const validReissuedCodes = (value: unknown) => {
	if (!isRecord(value) || typeof value.reason !== "string" || !value.reason)
		return false;
	const { prefix, codes } = value;
	if (prefix === undefined && codes === undefined) return false;
	if (
		prefix !== undefined &&
		!(
			isRecord(prefix) &&
			typeof prefix.from === "string" &&
			typeof prefix.to === "string" &&
			prefix.from !== "" &&
			prefix.from !== prefix.to
		)
	)
		return false;
	if (codes === undefined) return true;
	if (!isRecord(codes)) return false;
	const successors = Object.values(codes);
	return (
		successors.every((code) => typeof code === "string" && code !== "") &&
		new Set(successors).size === successors.length
	);
};

export const parseCrosswalkAdapters = (
	contents: string,
	path: string,
): CrosswalkAdapter[] => {
	const file: unknown = JSON.parse(contents);
	if (
		!isRecord(file) ||
		file.schemaVersion !== 1 ||
		!Array.isArray(file.crosswalks)
	) {
		throw new Error(`Invalid crosswalk adapter manifest at ${path}`);
	}
	return file.crosswalks.map((adapter: unknown) => {
		if (
			!isRecord(adapter) ||
			typeof adapter.id !== "string" ||
			!(
				validPropertyAdapter(adapter) ||
				validAreaOverlapAdapter(adapter) ||
				validPopulationOverlapAdapter(adapter) ||
				validPostcodeOverlapAdapter(adapter) ||
				validGeometricContainmentAdapter(adapter) ||
				validBestFitAdapter(adapter) ||
				validExtentContinuityAdapter(adapter)
			)
		) {
			throw new Error(`Invalid crosswalk adapter at ${path}`);
		}
		return adapter;
	});
};
