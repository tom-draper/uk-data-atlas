import { featureAreaSqKm, getProp } from "@uk-data-atlas/datasets";
import { BOUNDARY_CATALOG } from "@/lib/data/boundaries/catalog";
import type { PopulationCodeResolver } from "@/lib/data/boundaries/codeMapper";
import { calculateTotal } from "@uk-data-atlas/datasets";
import { detectWardCodeForYear } from "@/lib/map/manager/propertyDetector";
import type {
	AggregatedPopulationData,
	BoundaryData,
	BoundaryGeojson,
	Feature,
	PopulationDataset,
	SelectedArea,
} from "@/lib/types";
import { getFeatureProp, type BoundaryType } from "@/lib/types";
import {
	getAreaCachedValue,
	getLadCachedValue,
	populationAreaMappingsAvailable,
	resolvePopulationAreaWards,
	type PopulationWardRecord,
} from "./demographicData";
import {
	selectedAreaLadCode,
	type LadResolver,
} from "../areas/selectedAreaLad";

export type PopulationDensity = {
	density: number | null;
	areaSqKm: number | null;
	total: number | null;
	/**
	 * Set when a ward has no population record of its own and the figures are
	 * those of the local authority containing it.
	 */
	fallbackLadCode?: string;
};

export type PopulationDensityInput = {
	dataset: PopulationDataset;
	aggregatedData: Record<number, AggregatedPopulationData> | null;
	boundaryData: BoundaryData;
	selectedArea: SelectedArea | null;
	codeMapper?: PopulationCodeResolver & LadResolver;
};

const emptyDensity = (): PopulationDensity => ({
	density: null,
	areaSqKm: null,
	total: null,
});

const densityCache = new Map<string, Map<number, PopulationDensity>>();
const featureIndexCache = new WeakMap<object, Map<string, Feature>>();

const featureIndex = (
	geojson: BoundaryGeojson,
	wardCodeProp: string,
): Map<string, Feature> => {
	let index = featureIndexCache.get(geojson);
	if (!index) {
		index = new Map();
		for (const feature of geojson.features) {
			const code = feature.properties
				? getFeatureProp(feature.properties, wardCodeProp)
				: undefined;
			if (code) index.set(String(code), feature);
		}
		featureIndexCache.set(geojson, index);
	}
	return index;
};

const densityForWard = (feature: Feature, total: number): PopulationDensity => {
	const areaSqKm = featureAreaSqKm(feature);
	return {
		density: areaSqKm > 0 ? total / areaSqKm : 0,
		areaSqKm,
		total,
	};
};

/** The selected converted boundary's record and geometry, when it is present. */
const densityForConvertedArea = (
	dataset: PopulationDataset,
	boundaryData: BoundaryData,
	selectedArea: SelectedArea,
): PopulationDensity | null => {
	const boundaryType = (dataset as { boundaryType: string }).boundaryType;
	if (selectedArea.type !== boundaryType || boundaryType === "ward")
		return null;
	const boundaryYear = (dataset as { boundaryYear: number }).boundaryYear;
	const geojson = (
		boundaryData as Partial<Record<string, Record<number, BoundaryGeojson>>>
	)[boundaryType]?.[boundaryYear];
	const codeProps =
		BOUNDARY_CATALOG[boundaryType as BoundaryType]?.properties.code;
	const record = dataset.data[selectedArea.code];
	if (!geojson || !codeProps || !record) return emptyDensity();
	const feature = geojson.features.find(
		(candidate) =>
			getProp(candidate.properties, codeProps) === selectedArea.code,
	);
	return feature
		? densityForWard(feature, calculateTotal(record.total))
		: emptyDensity();
};

const densityForWards = (
	wardRecords: PopulationWardRecord[] | null,
	geojson: BoundaryGeojson,
	dataset: PopulationDataset,
): PopulationDensity => {
	if (!wardRecords?.length) return emptyDensity();

	const wardCodeProp = detectWardCodeForYear(
		geojson.features,
		dataset.boundaryYear,
	);
	const features = featureIndex(geojson, wardCodeProp);
	let total = 0;
	let areaSqKm = 0;
	for (const wardRecord of wardRecords) {
		const feature = features.get(wardRecord.code);
		if (!feature) continue;
		total += calculateTotal(wardRecord.data.total);
		areaSqKm += featureAreaSqKm(feature);
	}
	return areaSqKm > 0
		? { density: total / areaSqKm, areaSqKm, total }
		: emptyDensity();
};

const densityForLad = (
	dataset: PopulationDataset,
	geojson: BoundaryGeojson,
	ladCode: string,
	codeMapper: PopulationCodeResolver | undefined,
): PopulationDensity => {
	if (!codeMapper?.getWardsForLad) return emptyDensity();
	const ladArea: SelectedArea = {
		type: "localAuthority",
		code: ladCode,
		name: ladCode,
		data: null,
	};
	return getLadCachedValue(
		densityCache,
		ladCode,
		dataset.year,
		dataset,
		codeMapper.getMappingGeneration(),
		() =>
			densityForWards(
				resolvePopulationAreaWards(dataset, ladArea, codeMapper),
				geojson,
				dataset,
			),
	);
};

/** Resolves density values for the aggregate, ward, and mapped larger areas. */
export const resolvePopulationDensity = ({
	dataset,
	aggregatedData,
	boundaryData,
	selectedArea,
	codeMapper,
}: PopulationDensityInput): PopulationDensity => {
	if (selectedArea === null) {
		const aggregate = aggregatedData?.[dataset.year];
		return aggregate
			? {
					density: aggregate.density,
					areaSqKm: aggregate.totalArea,
					total: aggregate.populationStats.total,
				}
			: emptyDensity();
	}

	const converted = densityForConvertedArea(
		dataset,
		boundaryData,
		selectedArea,
	);
	if (converted) return converted;

	const geojson = boundaryData.ward[dataset.boundaryYear];
	if (!geojson) return emptyDensity();

	if (selectedArea.type === "ward") {
		const wardRecord = resolvePopulationAreaWards(
			dataset,
			selectedArea,
			codeMapper,
		)?.[0];
		const wardCodeProp = detectWardCodeForYear(
			geojson.features,
			dataset.boundaryYear,
		);
		const feature =
			wardRecord &&
			featureIndex(geojson, wardCodeProp).get(wardRecord.code);
		if (wardRecord && feature)
			return densityForWard(
				feature,
				calculateTotal(wardRecord.data.total),
			);

		// Wards from a newer boundary release may have no counterpart in the
		// census ward vintage; fall back to the authority containing them.
		const ladCode = selectedAreaLadCode(selectedArea, codeMapper);
		if (!ladCode) return emptyDensity();
		const ladDensity = densityForLad(dataset, geojson, ladCode, codeMapper);
		return ladDensity.total
			? { ...ladDensity, fallbackLadCode: ladCode }
			: emptyDensity();
	}

	if (!populationAreaMappingsAvailable(selectedArea, codeMapper))
		return emptyDensity();

	if (selectedArea.type === "localAuthority")
		return densityForLad(dataset, geojson, selectedArea.code, codeMapper);

	const mappingGeneration = codeMapper?.getMappingGeneration() ?? 0;
	const calculate = () =>
		densityForWards(
			resolvePopulationAreaWards(dataset, selectedArea, codeMapper),
			geojson,
			dataset,
		);
	if (selectedArea.type === "constituency") {
		return getAreaCachedValue(
			densityCache,
			`constituency-${selectedArea.code}`,
			dataset.year,
			dataset,
			mappingGeneration,
			calculate,
		);
	}

	return emptyDensity();
};
