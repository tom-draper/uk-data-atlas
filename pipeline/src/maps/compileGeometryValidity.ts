import Orientation from "jsts/org/locationtech/jts/algorithm/Orientation.js";
import RobustLineIntersector from "jsts/org/locationtech/jts/algorithm/RobustLineIntersector.js";
import Coordinate from "jsts/org/locationtech/jts/geom/Coordinate.js";
import GeometryFactory from "jsts/org/locationtech/jts/geom/GeometryFactory.js";
import GeoJSONReader from "jsts/org/locationtech/jts/io/GeoJSONReader.js";
import IsValidOp from "jsts/org/locationtech/jts/operation/valid/IsValidOp.js";
import {
	GEOMETRY_VALIDITY_METHOD,
	type GeometryValidityIssue,
	type GeometryValidityReport,
} from "@uk-data-atlas/geography";
import {
	roundPacked,
	unpackGeometry,
	type PackedGeometry,
} from "@uk-data-atlas/geography";

const reader = new GeoJSONReader(new GeometryFactory());

const ISSUE_CODES = [
	"topology-error",
	"repeated-point",
	"hole-outside-shell",
	"nested-holes",
	"disconnected-interior",
	"self-intersection",
	"ring-self-intersection",
	"nested-shells",
	"duplicate-rings",
	"too-few-points",
	"invalid-coordinate",
	"ring-not-closed",
];

const invalid = (issue: GeometryValidityIssue): GeometryValidityReport => ({
	method: GEOMETRY_VALIDITY_METHOD,
	status: "invalid",
	issue,
});

const unchecked = (
	reason: Extract<
		GeometryValidityReport,
		{ status: "not-checked" }
	>["reason"],
): GeometryValidityReport => ({
	method: GEOMETRY_VALIDITY_METHOD,
	status: "not-checked",
	reason,
});

/** Reports by geometry, so an area checked while rounding isn't checked again. */
const reports = new WeakMap<PackedGeometry, GeometryValidityReport>();

export const compileGeometryValidity = (
	packed: PackedGeometry,
): GeometryValidityReport => {
	let report = reports.get(packed);
	if (!report) {
		report = checkGeometry(packed);
		reports.set(packed, report);
	}
	return report;
};

/**
 * Rounded to seven decimal places, unless that makes a valid area invalid:
 * vertices of two parts less than a centimetre apart can cross, or a ring
 * that narrow can collapse. Those areas keep their source coordinates.
 */
export const roundKeepingValidity = (
	packed: PackedGeometry,
): PackedGeometry => {
	const rounded = roundPacked(packed);
	return compileGeometryValidity(rounded).status === "invalid" &&
		compileGeometryValidity(packed).status === "valid"
		? packed
		: rounded;
};

type ShellEdge = {
	start: Coordinate;
	end: Coordinate;
	west: number;
	south: number;
	east: number;
	north: number;
};

const shellIntersector = new RobustLineIntersector();

/**
 * Prove the common case of a single simple shell using JSTS segment tests.
 * A closed ring with no zero-length edges and with adjacent edges meeting
 * only at their shared vertex bounds one connected interior. Any other
 * case goes through IsValidOp to retain its validity report and error point.
 */
const isSimplePackedShell = (
	packed: Extract<PackedGeometry, { kind: "packed" }>,
): boolean => {
	const { type, counts, positions, stride } = packed;
	const ringLevel = type === "Polygon" ? 1 : 2;
	if (
		counts.length !== ringLevel + 1 ||
		counts.some((level) => level.length !== 1) ||
		counts[ringLevel - 1]![0] !== 1 ||
		(type === "MultiPolygon" && counts[0]![0] !== 1)
	)
		return false;
	const length = counts[ringLevel]![0]!;
	// Bound the cost of the sweep. Larger rings use JSTS's monotone chains.
	if (
		length < 4 ||
		length > 1024 ||
		!Number.isInteger(stride) ||
		stride < 2 ||
		length * stride !== positions.length
	)
		return false;
	const last = positions.length - stride;
	if (
		positions[0] !== positions[last] ||
		positions[1] !== positions[last + 1]
	)
		return false;

	const vertices: Coordinate[] = [];
	for (let at = 0; at < last; at += stride) {
		const x = positions[at]!;
		const y = positions[at + 1]!;
		if (!(Math.abs(x) <= 180 && Math.abs(y) <= 90)) return false;
		vertices.push(new Coordinate(x, y));
	}

	const edges: ShellEdge[] = [];
	for (let i = 0; i < vertices.length; i++) {
		const start = vertices[i]!;
		const end = vertices[(i + 1) % vertices.length]!;
		if (start.x === end.x && start.y === end.y) return false;
		edges.push({
			start,
			end,
			west: Math.min(start.x, end.x),
			south: Math.min(start.y, end.y),
			east: Math.max(start.x, end.x),
			north: Math.max(start.y, end.y),
		});
	}
	edges.sort((a, b) => a.west - b.west);
	let pairs = 0;
	for (let i = 0; i < edges.length; i++) {
		const a = edges[i]!;
		for (let j = i + 1; j < edges.length; j++) {
			const b = edges[j]!;
			if (b.west > a.east) break;
			if (++pairs > 32 * edges.length) return false;
			if (a.south > b.north || b.south > a.north) continue;
			if (a.end === b.start || b.end === a.start) {
				// These segments already share one endpoint. If their boxes
				// overlap at more than one point, check for collinear overlap.
				if (
					b.west === Math.min(a.east, b.east) &&
					Math.max(a.south, b.south) === Math.min(a.north, b.north)
				)
					continue;
				const [first, second] = a.end === b.start ? [a, b] : [b, a];
				if (Orientation.index(first.start, first.end, second.end) === 0)
					return false;
			} else {
				shellIntersector.computeIntersection(
					a.start,
					a.end,
					b.start,
					b.end,
				);
				if (shellIntersector.hasIntersection()) return false;
			}
		}
	}
	return true;
};

const checkGeometry = (packed: PackedGeometry): GeometryValidityReport => {
	if (packed.kind === "collection") return unchecked("unsupported-geometry");
	const type = packed.kind === "packed" ? packed.type : packed.geometry.type;
	if (type !== "Polygon" && type !== "MultiPolygon")
		return unchecked("unsupported-geometry");
	if (
		packed.kind === "packed" &&
		(packed.positions.length / packed.stride >
			GEOMETRY_VALIDITY_METHOD.positionLimit ||
			packed.counts.some(
				(counts) =>
					counts.length > GEOMETRY_VALIDITY_METHOD.positionLimit,
			))
	)
		return unchecked("position-limit");
	if (packed.kind === "packed" && isSimplePackedShell(packed))
		return { method: GEOMETRY_VALIDITY_METHOD, status: "valid" };
	const geometry = unpackGeometry(packed);
	const coordinates = geometry.coordinates;
	if (!Array.isArray(coordinates))
		return invalid({
			code: "invalid-structure",
			message: "Expected polygons.",
		});
	const polygons = geometry.type === "Polygon" ? [coordinates] : coordinates;
	const normalized: number[][][][] = [];
	let positions = 0;
	let components = polygons.length;
	if (components > GEOMETRY_VALIDITY_METHOD.positionLimit)
		return unchecked("position-limit");
	for (const polygon of polygons) {
		if (!Array.isArray(polygon))
			return invalid({
				code: "invalid-structure",
				message: "Expected rings.",
			});
		components += polygon.length;
		if (components > GEOMETRY_VALIDITY_METHOD.positionLimit)
			return unchecked("position-limit");
		const rings: number[][][] = [];
		for (const ring of polygon) {
			if (!Array.isArray(ring))
				return invalid({
					code: "invalid-structure",
					message: "Expected a ring.",
				});
			positions += ring.length;
			if (positions > GEOMETRY_VALIDITY_METHOD.positionLimit)
				return unchecked("position-limit");
			if (ring.length < 4)
				return invalid({
					code: "too-few-points",
					message:
						"A ring needs at least four positions including closure.",
				});
			const xy: number[][] = [];
			for (const position of ring) {
				if (
					!Array.isArray(position) ||
					typeof position[0] !== "number" ||
					typeof position[1] !== "number" ||
					!Number.isFinite(position[0]) ||
					!Number.isFinite(position[1])
				)
					return invalid({
						code: "invalid-coordinate",
						message:
							"Positions must have finite X and Y ordinates.",
					});
				xy.push([position[0], position[1]]);
			}
			const first = xy[0]!;
			const last = xy[xy.length - 1]!;
			if (first[0] !== last[0] || first[1] !== last[1])
				return invalid({
					code: "ring-not-closed",
					message:
						"Ring endpoints must have equal X and Y ordinates.",
				});
			rings.push(xy);
		}
		normalized.push(rings);
	}
	try {
		const operation = new IsValidOp(
			reader.read({ type: "MultiPolygon", coordinates: normalized }),
		);
		const error = operation.getValidationError();
		if (!error)
			return { method: GEOMETRY_VALIDITY_METHOD, status: "valid" };
		const coordinate: unknown = error.getCoordinate();
		return invalid({
			code: ISSUE_CODES[error.getErrorType()] ?? "topology-error",
			message: error.getMessage(),
			...(typeof coordinate === "object" &&
			coordinate !== null &&
			"x" in coordinate &&
			"y" in coordinate &&
			typeof coordinate.x === "number" &&
			typeof coordinate.y === "number" &&
			Number.isFinite(coordinate.x) &&
			Number.isFinite(coordinate.y)
				? {
						coordinate: [coordinate.x, coordinate.y] satisfies [
							number,
							number,
						],
					}
				: {}),
		});
	} catch {
		return unchecked("validator-error");
	}
};
