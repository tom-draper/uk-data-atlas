import { featureAreaSqKm } from "@uk-data-atlas/datasets";
import {
	PropertyDetector,
	type BoundaryCodeScope,
} from "@/lib/map/manager/propertyDetector";
import type { BoundaryGeojson, Features } from "@/lib/types";

const detector = new PropertyDetector();
const featuresByCode = new WeakMap<Features, Map<string, Features[number]>>();

/** The size of one area on the map, or undefined where it is not drawn. */
export function areaSizeOf(
	geojson: BoundaryGeojson | null,
	scope: BoundaryCodeScope,
	code: string,
): number | undefined {
	if (!geojson) return undefined;
	const { features } = geojson;
	let byCode = featuresByCode.get(features);
	if (!byCode) {
		const key = detector.detect(scope, features);
		byCode = new Map(
			features.map((feature) => [
				String(Reflect.get(feature.properties, key)),
				feature,
			]),
		);
		featuresByCode.set(features, byCode);
	}
	const feature = byCode.get(code);
	return feature && (featureAreaSqKm(feature) || undefined);
}
