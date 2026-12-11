import {
	geometryBounds,
	metresPerDegree,
	pointContainment,
	type Coordinate,
	type GeometryBounds,
} from "@uk-data-atlas/geography";
import type { GeoJsonGeometry } from "@uk-data-atlas/geometry";
import { MAX_BATCH_VALUES } from "@uk-data-atlas/relationships";
import { areaMetrics } from "./areaMetrics";
import type { PostcodePlacementContext } from "./areaProfilePostcodes";
import { selectProfileRelease } from "./areaProfileRelease";
import {
	invalidQuery,
	problem,
	requireGeography,
	type ApiResponse,
	type RequestBody,
	type RouteRequestFor,
} from "../runtime/index.ts";

/** The most vertices a drawn polygon may have. */
export const MAX_SHAPE_VERTICES = 5000;
/** The widest circle, in metres: wider areas are better named by codes. */
export const MAX_CIRCLE_RADIUS_M = 20_000;
/** The most areas a shape's bounding box may meet, each read and tested. */
export const MAX_SHAPE_CANDIDATES = 2000;

export const SHAPE_RULE =
	"An area is included whole when its label point, a point guaranteed to lie inside it, lies inside the shape; otherwise it is left out whole. Nothing is apportioned, so every value stays exact, and the selected areas cover the shape only as closely as the geography's areas allow.";

export type ProfileShape =
	| {
			type: "polygon";
			geometry: {
				type: "Polygon" | "MultiPolygon";
				coordinates: unknown;
			};
	  }
	| { type: "circle"; center: Coordinate; radiusM: number };

export type ShapeSelectionContext = PostcodePlacementContext &
	RouteRequestFor<"intersectingAreas" | "geometryFor">["context"];

export type ShapeSelection = {
	boundaryRelease: string;
	codes: string[];
	shape: {
		type: ProfileShape["type"];
		rule: string;
		candidates: number;
		included: number;
		shapeAreaKm2: number;
		selectedAreaKm2: number;
	};
};

const round = (value: number, places = 3) =>
	Math.round(value * 10 ** places) / 10 ** places;

const isPosition = (value: unknown): value is Coordinate =>
	Array.isArray(value) &&
	(value.length === 2 || value.length === 3) &&
	value.every((part) => typeof part === "number" && Number.isFinite(part)) &&
	Math.abs(value[0] as number) <= 180 &&
	Math.abs(value[1] as number) <= 90;

/** Why a polygon's rings are not usable, or undefined when they are. */
const polygonProblem = (polygons: unknown[]): string | undefined => {
	let vertices = 0;
	for (const rings of polygons) {
		if (!Array.isArray(rings) || rings.length === 0)
			return "Each polygon needs at least an outer ring.";
		for (const ring of rings) {
			if (!Array.isArray(ring) || ring.length < 4)
				return "Each ring needs at least four positions, the last repeating the first.";
			if (!ring.every(isPosition))
				return "Each position must be [longitude, latitude] in WGS 84 degrees.";
			const first = ring[0] as Coordinate;
			const last = ring.at(-1) as Coordinate;
			if (first[0] !== last[0] || first[1] !== last[1])
				return "Each ring must be closed: its last position repeats its first.";
			vertices += ring.length;
		}
	}
	return vertices > MAX_SHAPE_VERTICES
		? `A polygon may have at most ${MAX_SHAPE_VERTICES} vertices; this one has ${vertices}.`
		: undefined;
};

const readPolygon = (value: unknown): ProfileShape | ApiResponse => {
	const geometry = value as { type?: unknown; coordinates?: unknown };
	if (
		typeof value !== "object" ||
		value === null ||
		(geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") ||
		!Array.isArray(geometry.coordinates) ||
		geometry.coordinates.length === 0
	)
		return invalidQuery(
			"polygon must be a GeoJSON Polygon or MultiPolygon geometry in WGS 84 longitude and latitude.",
		);
	const invalid = polygonProblem(
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.coordinates,
	);
	if (invalid) return invalidQuery(`polygon: ${invalid}`);
	return {
		type: "polygon",
		geometry: {
			type: geometry.type,
			coordinates: geometry.coordinates,
		},
	};
};

const readCircle = (value: unknown): ProfileShape | ApiResponse => {
	const circle = value as { center?: unknown; radiusM?: unknown };
	if (
		typeof value !== "object" ||
		value === null ||
		!isPosition(circle.center) ||
		typeof circle.radiusM !== "number" ||
		!Number.isFinite(circle.radiusM) ||
		circle.radiusM <= 0
	)
		return invalidQuery(
			"circle must be {center: [longitude, latitude], radiusM}, with a positive radius in metres.",
		);
	if (circle.radiusM > MAX_CIRCLE_RADIUS_M)
		return invalidQuery(
			`circle radiusM may be at most ${MAX_CIRCLE_RADIUS_M}; name a wider area by its codes.`,
		);
	return {
		type: "circle",
		center: [circle.center[0], circle.center[1]],
		radiusM: circle.radiusM,
	};
};

/**
 * The shape drawn in the body, if any: a polygon or a circle. Absent reads
 * as null; one that cannot be read refuses the request.
 */
export const readProfileShape = (
	body: RequestBody | undefined,
): ProfileShape | null | ApiResponse => {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body?.text ?? "");
	} catch {
		return null;
	}
	if (typeof parsed !== "object" || parsed === null) return null;
	const fields = parsed as { polygon?: unknown; circle?: unknown };
	if ("polygon" in fields && "circle" in fields)
		return invalidQuery("Draw one shape: a polygon or a circle, not both.");
	if ("polygon" in fields) return readPolygon(fields.polygon);
	if ("circle" in fields) return readCircle(fields.circle);
	return null;
};

/** The shape's bounding box and a test of whether a point lies inside it. */
const shapeTest = (
	shape: ProfileShape,
): { box: GeometryBounds; contains: (point: Coordinate) => boolean } => {
	if (shape.type === "polygon") {
		const geometry = shape.geometry as GeoJsonGeometry;
		const test = pointContainment(geometry);
		return {
			box: geometryBounds(geometry)!,
			contains: (point) => test(point) !== "outside",
		};
	}
	const [longitude, latitude] = shape.center;
	const scale = metresPerDegree(latitude);
	const reachLongitude = shape.radiusM / scale.longitude;
	const reachLatitude = shape.radiusM / scale.latitude;
	return {
		box: [
			longitude - reachLongitude,
			latitude - reachLatitude,
			longitude + reachLongitude,
			latitude + reachLatitude,
		],
		contains: ([x, y]) =>
			Math.hypot(
				(x - longitude) * scale.longitude,
				(y - latitude) * scale.latitude,
			) <= shape.radiusM,
	};
};

/**
 * The areas of the geography a drawn shape selects, whole, by their label
 * points. The boundaries are those in force at the end of the code year
 * unless a release is pinned, as for postcodes.
 */
export const selectShapeAreas = (
	context: ShapeSelectionContext,
	{
		shape,
		geography,
		codeYear,
		release,
	}: {
		shape: ProfileShape;
		geography: string;
		codeYear: string;
		release: string | null;
	},
): ShapeSelection | ApiResponse => {
	const { geographyResolver } = context;
	const unavailable = requireGeography(geographyResolver, "geometry");
	if (unavailable) return unavailable;
	const chosen = selectProfileRelease(context, {
		geography,
		codeYear,
		release,
		placing: "the shape",
	});
	if ("status" in chosen) return chosen;
	const { boundaryRelease } = chosen;
	const { box, contains } = shapeTest(shape);
	const found = geographyResolver.intersectingAreas(
		geography,
		boundaryRelease,
		box,
		MAX_SHAPE_CANDIDATES,
		false,
	);
	if (!found)
		return problem(
			503,
			"Catalogue Unavailable",
			"Build the geometry source registry before profiling a shape.",
		);
	if (found.more)
		return problem(
			422,
			"Shape Too Large",
			`The shape's bounding box meets ${found.matched} ${geography} areas of ${boundaryRelease}, and at most ${MAX_SHAPE_CANDIDATES} are tested. Draw a smaller shape or choose a coarser geography.`,
			{ code: "shape_too_large", areaCount: found.matched },
		);
	const codes: string[] = [];
	let selectedAreaKm2 = 0;
	for (const { code } of found.matches) {
		const resolved = geographyResolver.geometryFor({
			geography,
			boundaryRelease,
			code,
		});
		const metrics = resolved && areaMetrics(resolved.geometry);
		if (!metrics || !contains(metrics.labelPoint)) continue;
		codes.push(code);
		selectedAreaKm2 += metrics.areaKm2;
	}
	if (codes.length === 0)
		return problem(
			422,
			"No Areas Selected",
			`No ${geography} area of ${boundaryRelease} has its label point inside the shape. Draw a larger shape or choose a finer geography.`,
			{ code: "no_areas_selected", areaCount: found.matched },
		);
	if (codes.length > MAX_BATCH_VALUES)
		return problem(
			422,
			"Shape Too Large",
			`${codes.length} ${geography} areas of ${boundaryRelease} have their label points inside the shape, and at most ${MAX_BATCH_VALUES} make one area. Draw a smaller shape or choose a coarser geography.`,
			{ code: "shape_too_large", areaCount: codes.length },
		);
	const shapeAreaKm2 =
		shape.type === "circle"
			? (Math.PI * shape.radiusM ** 2) / 1e6
			: (areaMetrics(shape.geometry as GeoJsonGeometry)?.areaKm2 ?? 0);
	return {
		boundaryRelease,
		codes,
		shape: {
			type: shape.type,
			rule: SHAPE_RULE,
			candidates: found.matched,
			included: codes.length,
			shapeAreaKm2: round(shapeAreaKm2),
			selectedAreaKm2: round(selectedAreaKm2),
		},
	};
};
