import type { BoundaryGeojson } from "@lib/types";
import type { BoundaryType } from "@uk-data-atlas/datasets";
import type { ColorRange } from "@uk-data-atlas/datasets";
import type { MapOptions, NumericMapOptionsKey } from "@lib/types/mapOptions";
import { getSequentialColorExpression } from "@/lib/map/colorScale/datasetColors";
import type { BoundaryCodeScope } from "../manager/propertyDetector";
import { valueGeojson, type MapRenderContext } from "./context";

export type NumericDataset = {
	/** Names both the map mode and the options group holding its colour range. */
	type: NumericMapOptionsKey;
	boundaryType: BoundaryType;
	data: Record<string, unknown>;
};

export interface NumericMapConfig<T extends NumericDataset> {
	valueKey?: string;
	valueFor?(dataset: T, code: string, mapOptions: MapOptions): number | null;
	colorRange?: ColorRange;
	/** Identifies option-dependent source values for the transformed GeoJSON cache. */
	sourceMode?(dataset: T, mapOptions: MapOptions): string;
	invertColor?: boolean;
	getColorRange?(dataset: T, mapOptions: MapOptions): ColorRange;
	/**
	 * The range the options start with, where it depends on them; while the
	 * options still hold it, `getColorRange` decides. Defaults to `colorRange`.
	 */
	initialColorRange?(mapOptions: MapOptions): ColorRange;
}

/** Paints one value per boundary on the theme's sequential colour ramp. */
function renderChoropleth<T extends { data: Record<string, unknown> }>(
	ctx: MapRenderContext,
	geojson: BoundaryGeojson,
	dataset: T,
	mapOptions: MapOptions,
	scope: BoundaryCodeScope,
	sourceMode: string,
	dataForEvents: Record<string, unknown>,
	valueFor: (dataset: T, code: string) => number | null | undefined,
	getColorRange: (dataset: T, options: MapOptions) => ColorRange,
	invertColor = true,
): void {
	const codeProp = ctx.codeProp(scope, geojson.features);

	const transformedGeojson = valueGeojson(
		ctx,
		geojson,
		dataset,
		sourceMode,
		codeProp,
		(code) => valueFor(dataset, code),
	);
	ctx.layerManager.render({
		kind: "boundary-fill",
		data: transformedGeojson,
		colorExpression: getSequentialColorExpression(
			getColorRange(dataset, mapOptions),
			mapOptions.theme.id,
			invertColor,
		),
		visibility: mapOptions.visibility,
	});
	ctx.eventHandler.setupEventHandlers(dataForEvents, codeProp);
}

export function renderNumericDataset<T extends NumericDataset>(
	ctx: MapRenderContext,
	geojson: BoundaryGeojson,
	dataset: T,
	mapOptions: MapOptions,
	map: NumericMapConfig<T>,
): void {
	renderChoropleth(
		ctx,
		geojson,
		dataset,
		mapOptions,
		dataset.boundaryType,
		map.sourceMode?.(dataset, mapOptions) ?? dataset.type,
		dataset.data,
		(data, code) => {
			const mappedValue = map.valueFor?.(data, code, mapOptions);
			if (mappedValue !== undefined) return mappedValue;
			const value = map.valueKey
				? (
						data.data[code] as unknown as
							Record<string, unknown> | undefined
					)?.[map.valueKey]
				: null;
			return typeof value === "number" && Number.isFinite(value)
				? value
				: null;
		},
		(data, options) => {
			const configuredRange = options[dataset.type].colorRange;
			const initialRange =
				map.initialColorRange?.(options) ?? map.colorRange;
			if (
				map.getColorRange &&
				initialRange &&
				configuredRange.min === initialRange.min &&
				configuredRange.max === initialRange.max
			) {
				return map.getColorRange(data, options);
			}
			return configuredRange;
		},
		map.invertColor,
	);
}
