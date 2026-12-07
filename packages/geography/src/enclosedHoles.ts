/** Included in crosswalk provenance so overlays read before the repair are rebuilt. */
export const ENCLOSED_HOLES_VERSION = 1;

/**
 * Some ONS boundary files store a hole as a separate polygon of the same
 * MultiPolygon: a ring wound the way holes are, lying wholly inside another
 * of the area's polygons. Read as written, the area covers the hole twice
 * over; South Cambridgeshire in the December 2018 and April 2019 local
 * authorities, for instance, covers Cambridge. Such a ring is put back as a
 * hole of the polygon that encloses it.
 *
 * A ring wound the same way as its container is left alone: that is how an
 * island would be written, and it is not evidence of a misplaced hole.
 * Coordinates are compared as planar, in whatever CRS the source uses.
 */
type Ring = number[][];
type PolygonRings = Ring[];

const signedArea = (ring: Ring) => {
	let sum = 0;
	for (let i = 0; i < ring.length - 1; i++)
		sum +=
			ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
	return sum / 2;
};

const contains = (ring: Ring, [x, y]: number[]) => {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i]!;
		const [xj, yj] = ring[j]!;
		if (
			yi! > y! !== yj! > y! &&
			x! < ((xj! - xi!) * (y! - yi!)) / (yj! - yi!) + xi!
		)
			inside = !inside;
	}
	return inside;
};

/** The polygon index each misplaced hole belongs in, by the hole's index. */
const misplacedHoles = (polygons: PolygonRings[]) => {
	const areas = polygons.map((polygon) => signedArea(polygon[0] ?? []));
	const owners = new Map<number, number>();
	for (let inner = 0; inner < polygons.length; inner++) {
		const ring = polygons[inner]![0];
		if (!ring || areas[inner] === 0 || polygons[inner]!.length > 1)
			continue;
		let owner: number | undefined;
		for (let outer = 0; outer < polygons.length; outer++) {
			if (
				outer === inner ||
				Math.sign(areas[outer]!) === Math.sign(areas[inner]!) ||
				Math.abs(areas[outer]!) <= Math.abs(areas[inner]!)
			)
				continue;
			const [shell, ...holes] = polygons[outer]!;
			if (
				ring.every(
					(point) =>
						contains(shell!, point) &&
						!holes.some((hole) => contains(hole, point)),
				) &&
				(owner === undefined ||
					Math.abs(areas[outer]!) < Math.abs(areas[owner]!))
			)
				owner = outer;
		}
		if (owner !== undefined) owners.set(inner, owner);
	}
	// An island inside a misplaced hole stays an island.
	for (const [inner, owner] of [...owners])
		if (owners.has(owner)) owners.delete(inner);
	return owners;
};

/**
 * The geometry with each misplaced hole restored, or the same object when it
 * has none.
 */
export const restoreEnclosedHoles = <T>(geometry: T): T => {
	const { type, coordinates } = (geometry ?? {}) as {
		type?: unknown;
		coordinates?: unknown;
	};
	if (type !== "MultiPolygon" || !Array.isArray(coordinates)) return geometry;
	const polygons = coordinates as PolygonRings[];
	const owners = misplacedHoles(polygons);
	if (owners.size === 0) return geometry;
	const restored = polygons.map((polygon) => [...polygon]);
	for (const [inner, outer] of owners)
		restored[outer]!.push(polygons[inner]![0]!);
	return {
		...(geometry as object),
		coordinates: restored.filter((_, index) => !owners.has(index)),
	} as T;
};
