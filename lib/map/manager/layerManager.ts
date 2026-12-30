import type { BoundaryTiles } from "@/lib/data/boundaries/tiles";
import type { BoundaryGeojson } from "@uk-data-atlas/datasets";
import type { MapOptions } from "@/lib/types/mapOptions";
import type { MapInstance } from "@/lib/types/mapInstance";
import type { MapLayer } from "./layers";
import type { FillPaintConfig } from "./expressions";
import { valuePaint } from "../rendering/fillPaint";
import {
	BoundaryLayerController,
	type BoundaryLayerIds,
} from "./boundaryLayers";
import { LineLayerController } from "./lineLayers";
import { PointLayerController } from "./pointLayers";

/**
 * Public map-layer facade. Each controller owns one independent MapLibre
 * resource family while callers retain the original, declarative API.
 */
export class LayerManager {
	private readonly boundaries: BoundaryLayerController;
	private readonly points: PointLayerController;
	private readonly lines: LineLayerController;

	constructor(private readonly map: MapInstance) {
		this.boundaries = new BoundaryLayerController(map);
		this.points = new PointLayerController(map);
		this.lines = new LineLayerController(map);
	}

	render(layer: MapLayer): void {
		switch (layer.kind) {
			case "boundary-fill":
				this.paintBoundaries(
					layer.data,
					valuePaint(layer.colorExpression),
					layer.visibility,
				);
				return;
			case "points":
				this.points.update(
					layer.data,
					layer.visibility,
					layer.radius,
					layer.tooltip,
					layer.isDark,
				);
				return;
			case "line":
				this.lines.update(layer);
				return;
			case "vector-line":
				this.lines.updateVector(layer);
				return;
		}
	}

	/** The ids of the boundary layers drawn now. */
	boundaryLayerIds(): BoundaryLayerIds {
		return this.boundaries.ids;
	}

	/** The id the drawn release gives an area, if it holds it. */
	boundaryFeatureId(code: string, codeProp: string): number | undefined {
		return this.boundaries.featureIdOf(code, codeProp);
	}

	setDark(isDark: boolean): void {
		this.boundaries.setDark(isDark);
	}

	setBoundaryTiles(tiles: BoundaryTiles | null): void {
		this.boundaries.setTiles(tiles);
	}

	paintBoundaries(
		geojson: BoundaryGeojson,
		paint: FillPaintConfig,
		visibility: MapOptions["visibility"],
	): void {
		this.boundaries.paint(geojson, paint, visibility);
	}

	updateVisibility(visibility: MapOptions["visibility"]): void {
		this.boundaries.updateVisibility(visibility);
	}

	clearPointLayers(): void {
		this.points.clear();
	}

	clearLineLayer(id: string, vector = false): void {
		this.lines.clear(id, vector);
	}

	countRenderedFeaturesByProperty(
		id: string,
		property: string,
	): Record<string, number> | null {
		return this.lines.countRenderedFeaturesByProperty(id, property);
	}

	onIdle(callback: () => void): () => void {
		this.map.on("idle", callback);
		return () => this.map.off("idle", callback);
	}

	clearBoundaryData(): void {
		this.boundaries.clear();
	}

	setBorderVisibility(hidden: boolean): void {
		this.boundaries.setBorderVisibility(hidden);
	}
}
