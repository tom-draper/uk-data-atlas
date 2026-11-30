import { type BoundaryGeometry, outerRings } from "../types/geometry.ts";
import {
	type AgeGroups,
	type PopulationAgeSexRecord,
} from "../types/population.ts";

export const calculateTotal = (ageData: { [age: string]: number }): number => {
	let sum = 0;
	for (const key in ageData) sum += ageData[key];
	return sum;
};

/** Sums single-year ages into the five bands the atlas charts. */
export const calculateAgeGroups = (ageData: {
	[age: string]: number;
}): AgeGroups => {
	const groups: AgeGroups = {
		"0-17": 0,
		"18-29": 0,
		"30-44": 0,
		"45-64": 0,
		"65+": 0,
	};

	for (const age in ageData) {
		const ageNum = parseInt(age, 10);
		const count = ageData[age];
		if (ageNum <= 17) groups["0-17"] += count;
		else if (ageNum <= 29) groups["18-29"] += count;
		else if (ageNum <= 44) groups["30-44"] += count;
		else if (ageNum <= 64) groups["45-64"] += count;
		else groups["65+"] += count;
	}

	return groups;
};

export const calculateMedianAge = (
	population: PopulationAgeSexRecord,
): number | null => {
	if (!population?.total) return null;

	const ageData = population.total;
	const totalPop = calculateTotal(ageData);
	if (totalPop === 0) return null;

	const halfPop = totalPop / 2;
	let cumulativeSum = 0;

	for (let age = 0; age <= 90; age++) {
		cumulativeSum += ageData[age] || 0;
		if (cumulativeSum >= halfPop) return age;
	}

	return null;
};

// Area of one ring in square kilometres (roughly accurate for small areas)
const ringAreaSqKm = (ring: number[][]): number => {
	const R = 6371;
	if (ring.length < 4) return 0;

	let area = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const [lonStart, latStart] = ring[i];
		const [lonEnd, latEnd] = ring[i + 1];

		const latStartRad = (latStart * Math.PI) / 180;
		const latEndRad = (latEnd * Math.PI) / 180;
		const deltaLonRad = ((lonEnd - lonStart) * Math.PI) / 180;

		area += deltaLonRad * (Math.sin(latStartRad) + Math.sin(latEndRad));
	}

	return (area * R * R) / 2;
};

/** Combined area of the given outer rings, in square kilometres. */
export const ringsAreaSqKm = (rings: number[][][]): number =>
	rings.reduce(
		(total, ring) => total + (ring ? Math.abs(ringAreaSqKm(ring)) : 0),
		0,
	);

/**
 * Land area of a boundary geometry, in square kilometres. Holes are ignored:
 * only each part's outer ring counts, and a part with no ring contributes
 * nothing rather than throwing.
 */
export const polygonAreaSqKm = (geometry: BoundaryGeometry): number =>
	ringsAreaSqKm(outerRings(geometry));
