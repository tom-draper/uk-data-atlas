import type { MapMouseEvent } from "maplibre-gl";
import type { MapInstance } from "@/lib/types/mapInstance";

import { MapManagerCallbacks, type MapLayerMouseHandler } from "./callbacks";
import type { BoundaryType } from "@/lib/types";
import {
	boundaryTypeForCodeKey,
	boundaryYearForCodeKey,
	nameKeyForCodeKey,
} from "@/lib/data/boundaries/catalog";
import {
	OUTSIDE_DATASET_STATE,
	SELECTED_STATE,
	type BoundaryLayerIds,
} from "./boundaryLayers";
import { isItlBoundary, type SelectedLocalAuthority } from "@/lib/types/areas";
import { localAuthorityAt } from "./localAuthorityLookup";

const DEFAULT_IDS: BoundaryLayerIds = {
	source: "location-wards",
	fill: "wards-fill",
	line: "wards-line",
};

type MapMouseEventType = MapMouseEvent;

type MapFeature = {
	id?: string | number;
	properties?: Record<string, string | undefined>;
	state?: Record<string, unknown>;
};

/**
 * The area under the pointer, unless it is one the boundary layer is keeping
 * hidden because the drawn dataset leaves it out.
 */
const shownFeature = (features?: MapFeature[]): MapFeature | undefined =>
	features?.find(
		(feature) => feature.state?.[OUTSIDE_DATASET_STATE] !== true,
	);

function rafThrottle<T extends unknown[]>(
	func: (...args: T) => void,
): { handler: (...args: T) => void; cancel: () => void } {
	let rafId: number | null = null;
	let trailingArgs: T | null = null;

	const handler = (...args: T): void => {
		if (rafId === null) {
			// Leading: fire immediately, then open a window for trailing calls
			func(...args);
			rafId = requestAnimationFrame(() => {
				rafId = null;
				if (trailingArgs) {
					func(...trailingArgs);
					trailingArgs = null;
				}
			});
		} else {
			// Within the RAF window: keep only the latest args for the trailing call
			trailingArgs = args;
		}
	};

	const cancel = () => {
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
		trailingArgs = null;
	};

	return { handler, cancel };
}

export class EventHandler {
	private lastHoveredFeatureId: string | number | null = null;
	private lastHoveredLocalAuthorityCode: string | undefined;
	private currentData: Record<string, unknown> | null = null;
	private currentCodeProp: string = "";
	private currentNameProp: string = "";
	private currentBoundaryType: BoundaryType = "ward";
	private lockedArea:
		Parameters<NonNullable<MapManagerCallbacks["onAreaClick"]>>[0] | null =
		null;
	private canvas: HTMLCanvasElement;
	private _mouseMoveHandler: (
		e: MapMouseEventType & { features?: MapFeature[] },
	) => void;
	private _cancelMouseMove: () => void;
	private _mouseLeaveHandler: () => void;
	private _clickHandler: (
		e: MapMouseEventType & { features?: MapFeature[] },
	) => void;
	/** The fill layer the handlers are bound to, while they are. */
	private boundFill: string | null = null;
	/** The source holding the feature last marked as hovered. */
	private hoveredSource: string | null = null;
	/** The feature outlined as the clicked area, and the source holding it. */
	private selected: { source: string; id: string | number } | null = null;

	constructor(
		private map: MapInstance,
		private callbacks: MapManagerCallbacks,
		/** The boundary layers drawn now, which change with the release. */
		private layerIds: () => BoundaryLayerIds = () => DEFAULT_IDS,
		/** The id the drawn release gives an area, if it holds it. */
		private featureIdOf: (
			code: string,
			codeProp: string,
		) => string | number | undefined = () => undefined,
	) {
		this.canvas = this.map.getCanvas();
		const { handler, cancel } = rafThrottle(
			this.handleMouseMove.bind(this),
		);
		// MapLibre deletes `features` from the event once the listener returns,
		// so a call the throttle defers would see none and read as a leave.
		this._mouseMoveHandler = (e) => handler(e.features, e.point);
		this._cancelMouseMove = cancel;
		this._mouseLeaveHandler = this.handleMouseLeave.bind(this);
		this._clickHandler = this.handleAreaClick.bind(this);
	}

	setupEventHandlers(data: Record<string, unknown>, codeProp: string): void {
		const fill = this.layerIds().fill;
		const handlersAreCurrent =
			this.boundFill === fill &&
			this.currentData === data &&
			this.currentCodeProp === codeProp;
		this.currentData = data;
		this.currentCodeProp = codeProp;
		this.currentNameProp = this.nameProp(codeProp);
		this.currentBoundaryType = this.boundaryType(codeProp);
		this.outlineLockedArea();
		if (handlersAreCurrent) return;

		this.removeHandlers();

		this.map.on(
			"mousemove",
			fill,
			this._mouseMoveHandler as MapLayerMouseHandler,
		);
		this.map.on("mouseleave", fill, this._mouseLeaveHandler);
		this.map.on("click", fill, this._clickHandler as MapLayerMouseHandler);
		this.boundFill = fill;
	}

	// The catalogue pairs each code property with its name property and
	// geography, so neither has to be guessed from the key's spelling.
	nameProp(codeProp: string) {
		return nameKeyForCodeKey(codeProp) ?? codeProp.replace(/cd$/i, "NM");
	}

	boundaryType(codeProp: string): BoundaryType {
		return boundaryTypeForCodeKey(codeProp) ?? "ward";
	}

	private handleMouseMove(
		features: MapFeature[] | undefined,
		point: MapMouseEvent["point"],
	): void {
		const feature = shownFeature(features);
		if (!feature) {
			if (this.lastHoveredFeatureId !== null) this.handleMouseLeave();
			return;
		}
		const featureId = feature.id;

		if (featureId === undefined) return;
		const localAuthority = isItlBoundary(this.currentBoundaryType)
			? localAuthorityAt(this.map, point)
			: undefined;
		const sameFeature = featureId === this.lastHoveredFeatureId;
		if (
			sameFeature &&
			localAuthority?.code === this.lastHoveredLocalAuthorityCode
		)
			return;

		// Set cursor immediately for instant feedback
		this.canvas.style.cursor = "pointer";

		// Trigger callback immediately (perceived performance boost)
		const area = this.areaForFeature(feature, localAuthority);
		if (area) this.callbacks.onAreaHover?.(area);

		if (!sameFeature) this.setHoveredFeature(featureId);
		this.lastHoveredLocalAuthorityCode = localAuthority?.code;
	}

	private areaForFeature(
		feature: MapFeature,
		localAuthority?: SelectedLocalAuthority,
	) {
		const code =
			feature.properties?.[this.currentCodeProp] ??
			feature.properties?.code;
		if (!code || !this.currentData) return null;
		const name =
			feature.properties?.[this.currentNameProp] ??
			feature.properties?.name ??
			code;
		// Type assertion needed: TypeScript can't narrow the discriminated
		// SelectedArea union from a string variable at runtime.
		const boundaryYear = boundaryYearForCodeKey(this.currentCodeProp);
		return {
			type: this.currentBoundaryType,
			code,
			name,
			data: this.currentData[code] ?? null,
			...(boundaryYear === undefined ? {} : { boundaryYear }),
			...(localAuthority && { localAuthority }),
		} as Parameters<NonNullable<MapManagerCallbacks["onAreaClick"]>>[0];
	}

	private handleAreaClick(
		e: MapMouseEventType & { features?: MapFeature[] },
	): void {
		const feature = shownFeature(e.features);
		if (!feature) return;
		const localAuthority = isItlBoundary(this.currentBoundaryType)
			? localAuthorityAt(this.map, e.point)
			: undefined;
		const area = this.areaForFeature(feature, localAuthority);
		if (!area) return;
		this.lastHoveredLocalAuthorityCode = localAuthority?.code;

		const released =
			this.lockedArea?.type === area.type &&
			this.lockedArea.code === area.code;
		this.lockedArea = released ? null : area;
		this.outline(released ? undefined : feature.id);
		this.callbacks.onAreaClick?.(area);
	}

	/**
	 * Selects an area by code, as a click on it would, and says whether the map
	 * draws it. `codesIn` gives its codes in the drawn boundaries' year, the
	 * likeliest first.
	 */
	selectArea(
		type: BoundaryType,
		name: string,
		codesIn: (boundaryYear: number | undefined) => readonly string[],
	): boolean {
		if (!this.currentData || type !== this.currentBoundaryType)
			return false;
		const idOf = (code: string) =>
			this.featureIdOf(code, this.currentCodeProp);
		const code = codesIn(boundaryYearForCodeKey(this.currentCodeProp)).find(
			(candidate) => idOf(candidate) !== undefined,
		);
		if (code === undefined) return false;
		if (this.lockedArea?.type === type && this.lockedArea.code === code)
			return true;
		const area = this.areaForFeature({ properties: { code, name } });
		if (!area) return false;
		this.lockedArea = area;
		this.outline(idOf(code));
		this.callbacks.onAreaClick?.(area);
		return true;
	}

	/** Moves the outline to a feature of the drawn release, or to none. */
	private outline(id: string | number | undefined): void {
		const source = this.layerIds().source;
		const previous = this.selected;
		if (
			previous &&
			(previous.id !== id || previous.source !== source) &&
			this.map.getSource(previous.source)
		)
			this.map.setFeatureState(
				this.feature(previous.source, previous.id),
				{ [SELECTED_STATE]: false },
			);
		this.selected = null;
		if (id === undefined || !this.map.getSource(source)) return;
		this.map.setFeatureState(this.feature(source, id), {
			[SELECTED_STATE]: true,
		});
		this.selected = { source, id };
	}

	/**
	 * Outlines the clicked area on what is drawn now: a new release has its
	 * own ids, and a new map style has lost its feature state.
	 */
	private outlineLockedArea(): void {
		const area = this.lockedArea;
		if (!area && !this.selected) return;
		this.outline(
			area?.type === this.currentBoundaryType
				? this.featureIdOf(area.code, this.currentCodeProp)
				: undefined,
		);
	}

	private feature(source: string, id: string | number) {
		return this.map.getSource(source)?.type === "vector"
			? { source, sourceLayer: "boundaries", id }
			: { source, id };
	}

	/**
	 * Clears the hover mark, on the source that holds it: the release may
	 * have changed since, and its source with it.
	 */
	private unhover(): void {
		const source = this.hoveredSource;
		const id = this.lastHoveredFeatureId;
		this.lastHoveredFeatureId = null;
		this.hoveredSource = null;
		if (source === null || id === null || !this.map.getSource(source))
			return;
		this.map.setFeatureState(this.feature(source, id), { hover: false });
	}

	private setHoveredFeature(featureId: string | number): void {
		const source = this.layerIds().source;
		if (!this.map.getSource(source)) return;
		this.unhover();
		this.map.setFeatureState(this.feature(source, featureId), {
			hover: true,
		});
		this.lastHoveredFeatureId = featureId;
		this.hoveredSource = source;
	}

	private handleMouseLeave(): void {
		this._cancelMouseMove();
		this.unhover();
		this.lastHoveredLocalAuthorityCode = undefined;
		this.canvas.style.cursor = "";
		this.callbacks.onAreaHover?.(null);
	}

	private removeHandlers(): void {
		const fill = this.boundFill;
		if (fill === null) return;
		// Use the bound handlers for off
		this.map.off(
			"mousemove",
			fill,
			this._mouseMoveHandler as MapLayerMouseHandler,
		);
		this.map.off("mouseleave", fill, this._mouseLeaveHandler);
		this.map.off("click", fill, this._clickHandler as MapLayerMouseHandler);
		this.boundFill = null;
	}

	/** Whether an area has been clicked and is still held. */
	get hasLockedArea(): boolean {
		return this.lockedArea !== null;
	}

	clearAreaLock(): void {
		this.lockedArea = null;
		this.outline(undefined);
		this.handleMouseLeave();
	}

	destroy(): void {
		this._cancelMouseMove();
		this.removeHandlers();
		try {
			this.unhover();
			this.outline(undefined);
		} catch {}
		this._mouseMoveHandler = () => {};
		this._mouseLeaveHandler = () => {};
		this._clickHandler = () => {};
		this.currentData = null;
		this.lockedArea = null;
	}
}
