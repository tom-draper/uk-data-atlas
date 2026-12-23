import type { AreaShape } from "./areasByPosition.ts";
import { centreOf } from "./placeProfileGeometry.ts";

const KM_PER_DEGREE = 111.2;

/** Each area's closest others, by the distance between their centres. */
export function nearestAreas(areas: readonly AreaShape[], count: number) {
	const centres = areas.flatMap(({ ref, polygons }) => {
		const centre = centreOf(polygons);
		return centre ? [{ ref, centre }] : [];
	});
	return new Map(
		centres.map(({ ref, centre: [x, y] }) => {
			// Flat over the few kilometres between neighbouring towns.
			const kmPerLongitude =
				KM_PER_DEGREE * Math.cos((y * Math.PI) / 180);
			const nearest = centres
				.filter((other) => other.ref.code !== ref.code)
				.map((other) => ({
					code: other.ref.code,
					name: other.ref.name,
					distanceKm: Math.hypot(
						(other.centre[0] - x) * kmPerLongitude,
						(other.centre[1] - y) * KM_PER_DEGREE,
					),
				}))
				.sort((a, b) => a.distanceKm - b.distanceKm)
				.slice(0, count)
				.map((other) => ({
					...other,
					distanceKm: Math.round(other.distanceKm * 10) / 10,
				}));
			return [ref.code, nearest];
		}),
	);
}
