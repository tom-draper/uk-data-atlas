import { inBox, pointInGeom } from "@uk-data-atlas/datasets";
import type { AreaRef } from "@uk-data-atlas/catalogue/place-profile";
import { boundsOf, centreOf } from "./placeProfileGeometry.ts";

export type AreaShape = { ref: AreaRef; polygons: number[][][][] };

/** Points sampled along each side of a member's bounding box. */
const SAMPLES = 16;

const holds = (shape: ReturnType<typeof boxed>, [x, y]: number[]) =>
	inBox(x!, y!, shape.bbox) && pointInGeom(x!, y!, shape.geometry);

const boxed = ({ ref, polygons }: AreaShape) => ({
	ref,
	geometry: {
		type: "MultiPolygon",
		coordinates: polygons,
	} as GeoJSON.MultiPolygon,
	bbox: boundsOf([polygons]),
});

/** A grid of points inside a shape. */
function pointsInside(shape: ReturnType<typeof boxed>) {
	const [west, south, east, north] = shape.bbox;
	const points: number[][] = [];
	for (let i = 0; i < SAMPLES; i++)
		for (let j = 0; j < SAMPLES; j++) {
			const point = [
				west + ((i + 0.5) / SAMPLES) * (east - west),
				south + ((j + 0.5) / SAMPLES) * (north - south),
			];
			if (holds(shape, point)) points.push(point);
		}
	return points;
}

/**
 * Places each member in a container by where it lies, for areas no crosswalk
 * links. By "centre", a member is in the container its centre falls inside. By
 * "most", it is in the one holding over half of it, which suits members that
 * nest whole: a council's centre can be in the sea, or in the council it bends
 * around.
 */
export function areasByPosition(
	containers: Iterable<AreaShape>,
	members: Iterable<AreaShape>,
	by: "centre" | "most",
) {
	const shapes = [...containers].map(boxed);
	const containerOf = new Map<string, AreaRef>();
	const membersOf = new Map<string, AreaRef[]>();
	for (const member of members) {
		const centre = by === "centre" ? centreOf(member.polygons) : undefined;
		const points =
			by === "most"
				? pointsInside(boxed(member))
				: centre
					? [centre]
					: [];
		const container = shapes.find(
			(shape) =>
				points.filter((point) => holds(shape, point)).length >
				points.length / 2,
		)?.ref;
		if (!container) continue;
		containerOf.set(member.ref.code, container);
		membersOf.set(container.code, [
			...(membersOf.get(container.code) ?? []),
			member.ref,
		]);
	}
	for (const refs of membersOf.values())
		refs.sort((a, b) => a.name.localeCompare(b.name));
	return { containerOf, membersOf };
}
