import { geometryAreaM2 } from "./equalArea.ts";
import type { BoundaryGeometry } from "../types/geometry.ts";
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

/**
 * Area of a boundary geometry in square kilometres, less its holes. It uses
 * the one definition of an area's size, shared with the build's sidecars and
 * the API, so an area computed in the browser agrees with a served one.
 */
export const polygonAreaSqKm = (geometry: BoundaryGeometry): number =>
	geometryAreaM2(geometry) / 1e6;
