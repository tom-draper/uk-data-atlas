import { requireGeography } from "../runtime/index.ts";
import {
	envelope,
	invalidQuery,
	problem,
	requirementDetail,
	type ApiResponse,
} from "../runtime/index.ts";
import type { RouteRequestFor } from "../runtime/index.ts";
import { COVERS_MINIMUM_SHARE } from "@uk-data-atlas/places";
import { notBuilt, unsupported } from "@uk-data-atlas/areas";
import { areaKey } from "@uk-data-atlas/geography";
import type { NamedLocation } from "@uk-data-atlas/places";
import { cursorScope, paginate } from "../http/pagination";

const isCalendarDate = (value: string | null): value is string => {
	if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00.000Z`);
	return (
		!Number.isNaN(date.valueOf()) &&
		date.toISOString().slice(0, 10) === value
	);
};

export const selectedAsOf = (
	parsedUrl: URL,
): string | undefined | ApiResponse => {
	const asOf = parsedUrl.searchParams.get("asOf");
	if (asOf === null) return undefined;
	return isCalendarDate(asOf)
		? asOf
		: invalidQuery("asOf must be a calendar date in YYYY-MM-DD form.");
};

/** Leaves the geometry out unread: a location may fetch its own from disk. */
const withoutGeometry = (location: NamedLocation) => {
	const { geometry: _geometry, ...descriptors } =
		Object.getOwnPropertyDescriptors(location);
	return Object.defineProperties({}, descriptors);
};

/** Discovery endpoints for the Atlas's curated named locations. */
export const handleLocationRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
}: RouteRequestFor<
	| "locationParentCrosswalks"
	| "locationParents"
	| "namedLocation"
	| "namedLocations"
	| "reconcileMembers"
	| "releaseAreas"
	| "missingRequirement"
	| "crosswalksToLocationMembers"
	| "locationProjection"
	| "locationReleaseViews"
	| "locationMemberProjectionShards"
	| "locationParentProjectionShards"
>): ApiResponse | undefined => {
	if (
		segments.length === 2 &&
		segments[0] === "v1" &&
		segments[1] === "locations"
	) {
		const asOf = selectedAsOf(parsedUrl);
		if (typeof asOf !== "string" && asOf !== undefined) return asOf;
		const unavailable = requireGeography(
			context.geographyResolver,
			"named-locations",
		);
		if (unavailable) return unavailable;
		const namedLocations = context.geographyResolver.namedLocations(asOf);
		const query = parsedUrl.searchParams
			.get("q")
			?.trim()
			.toLocaleLowerCase();
		const locations = namedLocations.filter(
			(location) =>
				!query ||
				location.id.startsWith(query) ||
				location.label.toLocaleLowerCase().startsWith(query),
		);
		const page = paginate(parsedUrl, locations, {
			keyOf: (location) => location.id,
			subject: "location query",
			scope: cursorScope(releaseId, segments, asOf, query || null),
		});
		if ("problem" in page) return page.problem;
		return {
			status: 200,
			body: envelope(
				releaseId,
				page.items.map(withoutGeometry),
				page.nextCursor,
			),
		};
	}
	if (
		segments.length === 3 &&
		segments[0] === "v1" &&
		segments[1] === "locations" &&
		segments[2] === "alternatives"
	) {
		const query = parsedUrl.searchParams
			.get("q")
			?.trim()
			.toLocaleLowerCase();
		if (!query)
			return invalidQuery(
				"q is required to find named-location alternatives.",
			);
		const unavailable = requireGeography(
			context.geographyResolver,
			"named-locations",
		);
		if (unavailable) return unavailable;
		const alternatives = context.geographyResolver
			.namedLocations()
			.filter(
				(location) =>
					location.label
						.toLocaleLowerCase()
						.replace(/\s+\(.+$/, "") === query,
			)
			.map(({ id, label, kind, source }) => ({
				id,
				label,
				kind,
				...(source && { source }),
			}));
		return {
			status: 200,
			body: envelope(releaseId, { query, alternatives }),
		};
	}
	if (
		segments.length === 4 &&
		segments[0] === "v1" &&
		segments[1] === "locations" &&
		segments[3] === "comparison"
	) {
		const from = parsedUrl.searchParams.get("from");
		const to = parsedUrl.searchParams.get("to");
		if (!isCalendarDate(from) || !isCalendarDate(to))
			return invalidQuery(
				"from and to must be calendar dates in YYYY-MM-DD form.",
			);
		const location = context.geographyResolver.namedLocation(segments[2]!);
		if (!location)
			return problem(
				404,
				"Not Found",
				"No named location matches that identity.",
			);
		const before = new Set(
			context.geographyResolver.namedLocation(location.id, from)
				?.memberCodes ?? [],
		);
		const after = new Set(
			context.geographyResolver.namedLocation(location.id, to)
				?.memberCodes ?? [],
		);
		return {
			status: 200,
			body: envelope(releaseId, {
				location: { id: location.id, label: location.label },
				from,
				to,
				retained: [...before].filter((code) => after.has(code)),
				added: [...after].filter((code) => !before.has(code)),
				removed: [...before].filter((code) => !after.has(code)),
			}),
		};
	}
	if (
		segments.length === 3 &&
		segments[0] === "v1" &&
		segments[1] === "locations"
	) {
		const asOf = selectedAsOf(parsedUrl);
		if (typeof asOf !== "string" && asOf !== undefined) return asOf;
		const includes = parsedUrl.searchParams
			.getAll("include")
			.flatMap((value) => value.split(","))
			.map((value) => value.trim())
			.filter(Boolean);
		if (includes.some((include) => include !== "capabilities"))
			return problem(
				400,
				"Invalid Include",
				"The location resource supports `include=capabilities`.",
			);
		const location = context.geographyResolver.namedLocation(
			segments[2]!,
			asOf,
		);
		if (!location)
			return problem(
				404,
				"Not Found",
				"No named location matches that identity.",
			);
		return {
			status: 200,
			body: envelope(releaseId, {
				...location,
				...(includes.length > 0
					? {
							capabilities: locationCapabilities(
								context,
								location,
							),
						}
					: {}),
			}),
		};
	}
	if (
		segments.length === 4 &&
		segments[0] === "v1" &&
		segments[1] === "locations" &&
		segments[3] === "geometry"
	) {
		const location = context.geographyResolver.namedLocation(segments[2]!);
		if (!location)
			return problem(
				404,
				"Not Found",
				"No named location matches that identity.",
			);
		const { geometry } = location;
		return geometry
			? {
					status: 200,
					body: envelope(releaseId, {
						type: "Feature",
						id: location.id,
						properties: {
							id: location.id,
							label: location.label,
							memberGeography: location.memberGeography,
							boundaryRelease: geometry.boundaryRelease,
							bbox: geometry.bbox,
						},
						geometry: geometry.geometry,
					}),
				}
			: problem(
					503,
					"Geometry Unavailable",
					"No fully resolved member release with raw geometry is available for this location.",
				);
	}
	if (
		segments.length === 4 &&
		segments[0] === "v1" &&
		segments[1] === "locations" &&
		segments[3] === "members"
	) {
		const asOf = selectedAsOf(parsedUrl);
		if (typeof asOf !== "string" && asOf !== undefined) return asOf;
		const location = context.geographyResolver.namedLocation(
			segments[2]!,
			asOf,
		);
		if (!location)
			return problem(
				404,
				"Not Found",
				"No named location matches that identity.",
			);
		const memberGeography = location.memberGeography;
		const geography =
			parsedUrl.searchParams.get("geography") ?? memberGeography;
		const boundaryRelease = parsedUrl.searchParams.get("release");
		if (!boundaryRelease)
			return invalidQuery(
				"release is required to resolve a named location's members.",
			);
		const geographyResolver = context.geographyResolver;
		const areas = geographyResolver.releaseAreas(
			geography,
			boundaryRelease,
		);
		if (!areas)
			return problem(
				404,
				"Not Found",
				"No compiled area release matches the requested member geography and release.",
			);
		if (geography === memberGeography) {
			const members = location.memberCodes.flatMap((code) => {
				const area = areas.get(code);
				return area
					? [
							{
								id: areaKey(geography, boundaryRelease, code),
								...area,
							},
						]
					: [];
			});
			const resolvedCodes = new Set(members.map((member) => member.code));
			return {
				status: 200,
				body: envelope(releaseId, {
					location,
					composition: {
						kind: "declared-member-composite",
						officialGeography: false,
						status:
							resolvedCodes.size === location.memberCodes.length
								? ("complete" as const)
								: ("partial" as const),
						note: "This is a curated composite of declared member codes, not an official administrative geography. Aggregate only measures whose semantics permit summing these members.",
					},
					geography,
					boundaryRelease,
					membership: "direct-code-match",
					members,
					unresolvedMemberCodes: location.memberCodes.filter(
						(code) => !resolvedCodes.has(code),
					),
					coverage: geographyResolver.reconcileMembers(
						geography,
						boundaryRelease,
						location.memberCodes,
						resolvedCodes,
					),
				}),
			};
		}
		if (asOf !== undefined)
			return problem(
				422,
				"Operation Not Supported",
				"asOf currently selects direct member codes only; dated crosswalk projections have not been published.",
			);
		const resolver = context.geographyResolver;
		const candidates = resolver.crosswalksToLocationMembers(
			geography,
			boundaryRelease,
			memberGeography,
		);
		const requested = parsedUrl.searchParams.get("via");
		if (!requested)
			return invalidQuery(
				candidates.length === 0
					? `A named location is curated as ${memberGeography} codes, and no published crosswalk maps ${geography}/${boundaryRelease} to a ${memberGeography} release, so its members cannot be resolved there.`
					: `Name the crosswalk to resolve members through, with via=. Published for ${geography}/${boundaryRelease}: ${candidates.map((candidate) => `${candidate.id} (${candidate.method}, to ${candidate.to.boundaryRelease})`).join("; ")}.`,
			);
		const summary = candidates.find(
			(candidate) => candidate.id === requested,
		);
		if (!summary)
			return problem(
				404,
				"Not Found",
				`No published crosswalk ${requested} maps ${geography}/${boundaryRelease} to a ${memberGeography} release.`,
			);
		const unavailable = requireGeography(resolver, "location-projections");
		if (unavailable) return unavailable;
		const projection = resolver.locationProjection(
			location.id,
			geography,
			boundaryRelease,
			requested,
		);
		if (!projection)
			return problem(
				503,
				"Catalogue Unavailable",
				`No materialised location projection is available through ${requested}. Rebuild the location projection inventory.`,
			);
		return {
			status: 200,
			body: envelope(releaseId, {
				location,
				composition: {
					kind: "declared-member-composite",
					officialGeography: false,
					status:
						projection.partialMembers > 0
							? ("partial" as const)
							: ("complete" as const),
					note: "This is a curated composite projected through a published crosswalk, not an official administrative geography. Partial members must not be summed as whole areas.",
				},
				geography,
				boundaryRelease,
				membership: projection.membership,
				membershipNote:
					projection.membership === "fully-contained"
						? "Each area is placed wholly inside one member by the publisher's own lookup, so membership is exact and no area is counted in part."
						: "Areas are matched by area overlap. One straddling the edge of the location is returned with the share of it that lies inside, and marked partial; it is not a whole member of this location.",
				via: projection.via,
				members: projection.members.map((member) => ({
					id: areaKey(geography, boundaryRelease, member.code),
					...(areas.get(member.code) ?? {
						name: member.labels[0] ?? member.code,
					}),
					code: member.code,
					through: {
						id: areaKey(
							projection.parentGeography,
							projection.parentBoundaryRelease,
							member.throughCode,
						),
						code: member.throughCode,
					},
					relation: member.relation,
					...(member.weight === undefined
						? {}
						: { weight: member.weight }),
					...(member.partial ? { partial: true } : {}),
				})),
				partialMembers: projection.partialMembers,
				parentGeography: projection.parentGeography,
				parentBoundaryRelease: projection.parentBoundaryRelease,
				reach: projection.reach,
				coverage: projection.coverage,
			}),
		};
	}
	if (
		segments.length === 4 &&
		segments[0] === "v1" &&
		segments[1] === "locations" &&
		segments[3] === "parents"
	)
		return locationParents({ context, releaseId, parsedUrl, segments });
	return undefined;
};

/**
 * Published direct and crosswalk views for a curated location definition, as
 * `include=capabilities` expands it.
 */
const locationCapabilities = (
	context: RouteRequestFor<
		| "locationParentCrosswalks"
		| "locationParents"
		| "namedLocation"
		| "namedLocations"
		| "reconcileMembers"
		| "releaseAreas"
		| "missingRequirement"
		| "crosswalksToLocationMembers"
		| "locationProjection"
		| "locationReleaseViews"
		| "locationMemberProjectionShards"
		| "locationParentProjectionShards"
	>["context"],
	location: NamedLocation,
) => {
	const geographyResolver = context.geographyResolver;
	const areaAvailability = requireGeography(geographyResolver, "areas");
	const direct = areaAvailability
		? notBuilt(requirementDetail(areaAvailability))
		: (() => {
				const views = geographyResolver
					.locationReleaseViews(
						location.memberGeography,
						location.memberCodes,
					)
					.map(
						({
							geography,
							boundaryRelease,
							resolvedMemberCount,
						}) => ({
							geography,
							boundaryRelease,
							status:
								resolvedMemberCount ===
								location.memberCodes.length
									? ("available" as const)
									: ("partial" as const),
							memberCodeCount: location.memberCodes.length,
							resolvedMemberCount,
							href: `/v1/locations/${location.id}/members?release=${boundaryRelease}`,
						}),
					);
				return views.length > 0
					? { status: "available" as const, views }
					: unsupported(
							`No compiled ${location.memberGeography} release is available for this location.`,
						);
			})();
	const memberAvailability = requireGeography(
		geographyResolver,
		"location-projections",
	);
	const members = memberAvailability
		? notBuilt(requirementDetail(memberAvailability))
		: (() => {
				const views = geographyResolver
					.locationMemberProjectionShards(location.memberGeography)
					.map(({ shard, summary }) => ({
						geography: shard.geography,
						boundaryRelease: shard.boundaryRelease,
						via: {
							id: summary.id,
							method: summary.method,
							quality: summary.quality,
						},
						href: `/v1/locations/${location.id}/members?geography=${shard.geography}&release=${shard.boundaryRelease}&via=${summary.id}`,
					}));
				return views.length > 0
					? { status: "available" as const, views }
					: unsupported(
							`No published crosswalk projection reaches this location's ${location.memberGeography} members.`,
						);
			})();
	const parentAvailability = requireGeography(
		geographyResolver,
		"location-projections",
	);
	const parents = parentAvailability
		? notBuilt(requirementDetail(parentAvailability))
		: (() => {
				const views = geographyResolver
					.locationParentProjectionShards(location.memberGeography)
					.map(({ shard, summary }) => ({
						geography: shard.geography,
						boundaryRelease: shard.boundaryRelease,
						via: {
							id: summary.id,
							method: summary.method,
							quality: summary.quality,
						},
						href: `/v1/locations/${location.id}/parents?geography=${shard.geography}&release=${shard.boundaryRelease}&via=${summary.id}`,
					}));
				return views.length > 0
					? { status: "available" as const, views }
					: unsupported(
							`No published parent projection starts from this location's ${location.memberGeography} members.`,
						);
			})();
	return { direct, members, parents };
};

const RELATION_RULE = `A parent is covered when the location takes in all of it: for a containment lookup, every area the publisher places in the parent is a member; for an area-overlap crosswalk, the members cover at least ${COVERS_MINIMUM_SHARE} of its area. Otherwise the location only intersects it. locationWithin names the single parent holding every member, and is null when members fall in several parents or any is placed in none.`;

/**
 * The areas of a coarser geography a named location lies in, covers or meets,
 * read from projections compiled over a crosswalk out of its member geography.
 */
const locationParents = ({
	context,
	releaseId,
	parsedUrl,
	segments,
}: Pick<
	RouteRequestFor<
		| "locationParentCrosswalks"
		| "locationParents"
		| "namedLocation"
		| "namedLocations"
		| "reconcileMembers"
		| "releaseAreas"
		| "missingRequirement"
		| "crosswalksToLocationMembers"
		| "locationProjection"
		| "locationReleaseViews"
		| "locationMemberProjectionShards"
		| "locationParentProjectionShards"
	>,
	"context" | "releaseId" | "parsedUrl" | "segments"
>): ApiResponse => {
	const geographyResolver = context.geographyResolver;
	const location = geographyResolver.namedLocation(segments[2]!);
	if (!location)
		return problem(
			404,
			"Not Found",
			"No named location matches that identity.",
		);
	const geography = parsedUrl.searchParams.get("geography");
	const boundaryRelease = parsedUrl.searchParams.get("release");
	if (!geography || !boundaryRelease)
		return invalidQuery(
			"geography and release are required to find the areas a location lies in.",
		);
	const candidates = geographyResolver.locationParentCrosswalks(
		geography,
		boundaryRelease,
	);
	const requested = parsedUrl.searchParams.get("via");
	if (!requested)
		return invalidQuery(
			candidates.length === 0
				? `No published crosswalk runs from ${location.memberGeography} to ${geography}/${boundaryRelease}, so a location's parents there cannot be resolved.`
				: `Name the crosswalk to resolve parents through, with via=. Published for ${geography}/${boundaryRelease}: ${candidates.map((candidate) => candidate.crosswalkId).join("; ")}.`,
		);
	const projection = candidates.some(
		(candidate) => candidate.crosswalkId === requested,
	)
		? geographyResolver.locationParents(location.id, requested)
		: undefined;
	if (!projection)
		return problem(
			404,
			"Not Found",
			`No published crosswalk ${requested} runs from ${location.memberGeography} to ${geography}/${boundaryRelease}.`,
		);
	const parentAreas = geographyResolver.releaseAreas(
		geography,
		boundaryRelease,
	);
	const memberAreas = geographyResolver.releaseAreas(
		projection.memberGeography,
		projection.memberBoundaryRelease,
	);
	const parentId = (code: string) =>
		areaKey(geography, boundaryRelease, code);
	const memberId = (code: string) =>
		areaKey(
			projection.memberGeography,
			projection.memberBoundaryRelease,
			code,
		);
	return {
		status: 200,
		body: envelope(releaseId, {
			location,
			composition: {
				kind: "declared-member-composite",
				officialGeography: false,
				status:
					projection.unplaced.length > 0
						? ("partial" as const)
						: ("complete" as const),
				note: "This is a curated composite projected through a published crosswalk, not an official administrative geography. Partial members must not be summed as whole areas.",
			},
			geography,
			boundaryRelease,
			via: projection.via,
			memberGeography: projection.memberGeography,
			memberBoundaryRelease: projection.memberBoundaryRelease,
			relationRule: RELATION_RULE,
			locationWithin:
				projection.locationWithin === null
					? null
					: {
							id: parentId(projection.locationWithin),
							code: projection.locationWithin,
							name:
								parentAreas?.get(projection.locationWithin)
									?.name ?? projection.parents[0]?.labels[0],
						},
			parents: projection.parents.map((parent) => ({
				id: parentId(parent.code),
				code: parent.code,
				name: parentAreas?.get(parent.code)?.name ?? parent.labels[0],
				relation: parent.relation,
				members: parent.memberCodes.map((code) => ({
					id: memberId(code),
					code,
					name: memberAreas?.get(code)?.name ?? code,
				})),
				...(parent.parentMemberCount === undefined
					? {}
					: { parentMemberCount: parent.parentMemberCount }),
				...(parent.coveredShare === undefined
					? {}
					: { coveredShare: parent.coveredShare }),
			})),
			unplaced: projection.unplaced.map((code) => ({
				id: memberId(code),
				code,
				name: memberAreas?.get(code)?.name ?? code,
			})),
			coverage: projection.coverage,
		}),
	};
};
