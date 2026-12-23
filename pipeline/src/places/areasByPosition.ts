import { inBox, pointInGeom } from "@uk-data-atlas/datasets";
import type {
	AreaRef,
	BoundingBox,
} from "@uk-data-atlas/catalogue/place-profile";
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

/** The least share of a member that counts as being partly in a container. */
const PARTLY = 0.1;

const push = (map: Map<string, AreaRef[]>, code: string, ref: AreaRef) =>
	map.set(code, [...(map.get(code) ?? []), ref]);

const overlap = (
	[west, south, east, north]: BoundingBox,
	[w, s, e, n]: BoundingBox,
) => west <= e && w <= east && south <= n && s <= north;

/**
 * Places each member in a container by where it lies, for areas no crosswalk
 * links. By "centre", a member is in the container its centre falls inside. By
 * "most", it is in the one holding over half of it, which suits members that
 * nest whole: a council's centre can be in the sea, or in the council it bends
 * around. The other containers holding a tenth or more of a member are the ones
 * it is partly in.
 */
export function areasByPosition(
	containers: Iterable<AreaShape>,
	members: Iterable<AreaShape>,
	by: "centre" | "most",
) {
	const shapes = [...containers].map(boxed);
	const containerOf = new Map<string, AreaRef>();
	const membersOf = new Map<string, AreaRef[]>();
	const partlyIn = new Map<string, AreaRef[]>();
	const partsOf = new Map<string, AreaRef[]>();
	for (const area of members) {
		const member = boxed(area);
		const inside = by === "most" ? pointsInside(member) : [];
		const centre = inside.length === 0 && centreOf(area.polygons);
		const points = centre ? [centre] : inside;
		if (points.length === 0) continue;
		for (const shape of shapes) {
			if (!overlap(shape.bbox, member.bbox)) continue;
			const share =
				points.filter((point) => holds(shape, point)).length /
				points.length;
			if (share > 0.5) {
				containerOf.set(area.ref.code, shape.ref);
				push(membersOf, shape.ref.code, area.ref);
			} else if (share >= PARTLY) {
				push(partlyIn, area.ref.code, shape.ref);
				push(partsOf, shape.ref.code, area.ref);
			}
		}
	}
	for (const refs of [membersOf, partlyIn, partsOf].flatMap((map) => [
		...map.values(),
	]))
		refs.sort((a, b) => a.name.localeCompare(b.name));
	return { containerOf, membersOf, partlyIn, partsOf };
}
