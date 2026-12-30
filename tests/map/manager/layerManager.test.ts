import { afterEach, describe, expect, it, vi } from "vitest";
import { LayerManager } from "@/lib/map/manager/layerManager";
import { featureColorPaint, valuePaint } from "@/lib/map/rendering/fillPaint";

function createMap(styleLoaded = true) {
	const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
	const layers = new Set<string>();
	let isStyleLoaded = styleLoaded;
	let idleCallback: (() => void) | undefined;
	let mouseEnter: ((event: unknown) => void) | undefined;
	const popup: Record<string, ReturnType<typeof vi.fn>> = {};
	for (const method of [
		"addClassName",
		"addTo",
		"remove",
		"removeClassName",
		"setDOMContent",
		"setLngLat",
	]) {
		popup[method] = vi.fn(() => popup);
	}

	return {
		isStyleLoaded: () => isStyleLoaded,
		setStyleLoaded: (loaded: boolean) => {
			isStyleLoaded = loaded;
		},
		once: vi.fn((_event: string, callback: () => void) => {
			idleCallback = callback;
		}),
		triggerIdle: () => idleCallback?.(),
		getSource: (id: string) => sources.get(id),
		getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
		addSource: (id: string) => sources.set(id, { setData: vi.fn() }),
		addLayer: ({ id }: { id: string }) => layers.add(id),
		removeLayer: (id: string) => layers.delete(id),
		removeSource: (id: string) => sources.delete(id),
		setPaintProperty: vi.fn(),
		moveLayer: vi.fn(),
		setFeatureState: vi.fn(),
		setFilter: vi.fn(),
		getCanvas: () => ({ style: { cursor: "" } }),
		getZoom: () => 10,
		on: vi.fn((event: string, _layer: string, handler: unknown) => {
			if (event === "mouseenter") mouseEnter = handler as () => void;
		}),
		off: vi.fn(),
		createPopup: vi.fn(() => popup),
		triggerMouseEnter: (event: unknown) => mouseEnter?.(event),
		sources,
	};
}

afterEach(() => vi.unstubAllGlobals());

/** A border's opacity, which the clicked area's outline overrides. */
const outlined = (opacity: number) => [
	"case",
	["boolean", ["feature-state", "selected"], false],
	0.9,
	opacity,
];

describe("LayerManager visibility updates", () => {
	it("uses the configured marker size for a point dataset", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const visibility = {
			hideDataLayer: false,
			hideBorders: false,
			hideBoundaryLayer: false,
			hideOverlay: false,
			overlayOpacity: 0.6,
		};

		manager.render({
			kind: "points",
			data: { type: "FeatureCollection", features: [] },
			visibility,
			radius: { min: 1.5, max: 3.5 },
		});

		expect(map.setPaintProperty).toHaveBeenCalledWith(
			"custom-points-circle",
			"circle-radius",
			["interpolate", ["linear"], ["zoom"], 6, 1.5, 10, 3.5],
		);
	});

	it("creates point popups with the active map theme class", () => {
		const element = () => ({
			append: vi.fn(),
			appendChild: vi.fn(),
			className: "",
			textContent: "",
		});
		vi.stubGlobal("document", { createElement: element });
		const map = createMap();
		const manager = new LayerManager(map as any);

		manager.render({
			kind: "points",
			data: { type: "FeatureCollection", features: [] },
			visibility: {
				hideDataLayer: false,
				hideBorders: false,
				hideBoundaryLayer: false,
				hideOverlay: false,
				overlayOpacity: 0.6,
			},
			tooltip: { title: "Collision", fields: ["Severity"] },
			isDark: true,
		});

		map.triggerMouseEnter({
			features: [{ properties: { detail0: "Fatal" } }],
			lngLat: [0, 0],
		});

		expect(map.createPopup).toHaveBeenCalledWith(
			expect.objectContaining({
				className: "atlas-point-popup atlas-point-popup--dark",
			}),
		);
	});

	it("renders standalone line layers through the shared layer contract", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		manager.render({
			kind: "line",
			id: "rail-network",
			data: { type: "FeatureCollection", features: [] },
			visibility: {
				hideDataLayer: false,
				hideBorders: false,
				hideBoundaryLayer: false,
				hideOverlay: false,
				overlayOpacity: 0.6,
			},
			style: { color: "#d4006a", width: 2, opacity: 0.8 },
		});

		expect(map.getLayer("atlas-line-rail-network-stroke")).toBeDefined();
		expect(map.setPaintProperty).toHaveBeenCalledWith(
			"atlas-line-rail-network-stroke",
			"line-opacity",
			0.8,
		);
	});

	it("does not re-upload boundary GeoJSON when only visibility changes", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const geojson = {
			type: "FeatureCollection",
			crs: { type: "name", properties: { name: "CRS84" } },
			features: [
				{
					type: "Feature",
					properties: { color: "#ff0000" },
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[1, 0],
								[0, 1],
								[0, 0],
							],
						],
					},
				},
			],
		} as any;

		manager.paintBoundaries(geojson, featureColorPaint(), {
			hideDataLayer: false,
			hideBorders: false,
			hideBoundaryLayer: false,
			hideOverlay: false,
			overlayOpacity: 0.6,
		});
		const setData = map.sources.get("location-wards")!.setData;

		manager.updateVisibility({
			hideDataLayer: true,
			hideBorders: true,
			hideBoundaryLayer: false,
			hideOverlay: false,
			overlayOpacity: 0.4,
		});

		expect(setData).not.toHaveBeenCalled();
		expect(map.setPaintProperty).toHaveBeenCalledWith(
			"wards-fill",
			"fill-opacity",
			0.4,
		);
		expect(map.setPaintProperty).toHaveBeenCalledWith(
			"wards-line",
			"line-opacity",
			outlined(0),
		);
	});

	it("renders vector-tile line layers without loading national GeoJSON", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		manager.render({
			kind: "vector-line",
			id: "os-open-roads",
			source: {
				tiles: ["https://tiles.example/{z}/{x}/{y}.pbf"],
				sourceLayer: "RoadLink",
			},
			visibility: {
				hideDataLayer: false,
				hideBorders: false,
				hideBoundaryLayer: false,
				hideOverlay: false,
				overlayOpacity: 0.6,
			},
			style: { color: "#c2410c", width: 1 },
		});

		expect(
			map.getLayer("atlas-vector-line-os-open-roads-stroke"),
		).toBeDefined();
	});

	it("does not re-upload numeric GeoJSON when only the colour expression changes", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const geojson = {
			type: "FeatureCollection",
			crs: { type: "name", properties: { name: "CRS84" } },
			features: [],
		} as any;
		const visibility = {
			hideDataLayer: false,
			hideBorders: false,
			hideBoundaryLayer: false,
			hideOverlay: false,
			overlayOpacity: 0.6,
		};

		manager.paintBoundaries(
			geojson,
			valuePaint(["get", "value"]),
			visibility,
		);
		const setData = map.sources.get("location-wards")!.setData;

		manager.paintBoundaries(
			geojson,
			valuePaint([
				"interpolate",
				["linear"],
				["get", "value"],
				0,
				"#000",
				1,
				"#fff",
			]),
			visibility,
		);

		expect(setData).not.toHaveBeenCalled();
		expect(map.setPaintProperty).toHaveBeenCalledWith(
			"wards-fill",
			"fill-color",
			["interpolate", ["linear"], ["get", "value"], 0, "#000", 1, "#fff"],
		);
	});

	it("retries the latest boundary paint once a pending style becomes ready", () => {
		const map = createMap(false);
		const manager = new LayerManager(map as any);
		const visibility = {
			hideDataLayer: false,
			hideBorders: false,
			hideBoundaryLayer: false,
			hideOverlay: false,
			overlayOpacity: 0.6,
		};

		manager.paintBoundaries(
			{
				type: "FeatureCollection",
				crs: { type: "name", properties: { name: "CRS84" } },
				features: [],
			} as any,
			featureColorPaint(),
			visibility,
		);

		expect(map.getLayer("wards-fill")).toBeUndefined();
		expect(map.once).toHaveBeenCalledWith("idle", expect.any(Function));

		map.setStyleLoaded(true);
		map.triggerIdle();

		expect(map.getLayer("wards-fill")).toBeDefined();
	});

	it("paints while another source's tiles are still loading", () => {
		// The style is in place, but isStyleLoaded() reports false until every
		// source has finished parsing its tiles.
		const map = Object.assign(createMap(false), {
			style: { _loaded: true },
		});
		const manager = new LayerManager(map as any);

		manager.paintBoundaries(
			{
				type: "FeatureCollection",
				crs: { type: "name", properties: { name: "CRS84" } },
				features: [],
			} as any,
			featureColorPaint(),
			{
				hideDataLayer: false,
				hideBorders: false,
				hideBoundaryLayer: false,
				hideOverlay: false,
				overlayOpacity: 0.6,
			},
		);

		expect(map.once).not.toHaveBeenCalled();
		expect(map.getLayer("wards-fill")).toBeDefined();
	});
});

describe("LayerManager boundary values", () => {
	const visibility = {
		hideDataLayer: false,
		hideBorders: false,
		hideBoundaryLayer: false,
		hideOverlay: false,
		overlayOpacity: 0.6,
	};
	const square = (x: number) => ({
		type: "Polygon",
		coordinates: [
			[
				[x, 0],
				[x + 1, 0],
				[x, 1],
				[x, 0],
			],
		],
	});
	const geometries = [square(0), square(1), square(2)];
	// A dataset's collection: the shared boundary geometry, with its values.
	const collection = (values: Record<number, number>) =>
		({
			type: "FeatureCollection",
			crs: { type: "name", properties: { name: "CRS84" } },
			features: Object.entries(values).map(([id, value]) => ({
				type: "Feature",
				id: Number(id),
				properties: { code: `E0${id}`, value },
				geometry: geometries[Number(id)],
			})),
		}) as any;
	const lastPaint = (map: ReturnType<typeof createMap>, property: string) =>
		map.setPaintProperty.mock.calls.findLast(
			([, name]) => name === property,
		)?.[2];

	it("draws tiles with stable release ids and replaces the source for TopoJSON", () => {
		vi.stubGlobal("window", {
			location: { href: "http://localhost:3000/atlas" },
		});
		const map = createMap();
		const addSource = vi.spyOn(map, "addSource");
		const addLayer = vi.spyOn(map, "addLayer");
		const manager = new LayerManager(map as any);
		manager.setBoundaryTiles({
			href: "/data/boundaries/ward/test/boundaries.pmtiles",
			minZoom: 0,
			maxZoom: 12,
			codeKey: "WD26CD",
			ids: new Map([
				["E001", 1],
				["E002", 2],
			]),
		});
		const data = collection({ 0: 10 });
		data.features[0].properties = { WD26CD: "E002", value: 10 };
		data.features[0].geometry = null;
		manager.paintBoundaries(data, valuePaint(["get", "value"]), visibility);
		expect(addSource).toHaveBeenCalledWith("location-wards", {
			type: "vector",
			url: "pmtiles://http://localhost:3000/data/boundaries/ward/test/boundaries.pmtiles",
			minzoom: 0,
			maxzoom: 12,
		});
		expect(addLayer.mock.calls[0]?.[0]).toMatchObject({
			id: "wards-fill",
			"source-layer": "boundaries",
		});
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", sourceLayer: "boundaries", id: 2 },
			{ outsideDataset: false, value: 10 },
		);
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", sourceLayer: "boundaries", id: 1 },
			{ outsideDataset: true },
		);
		manager.paintBoundaries(data, valuePaint(["get", "value"]), visibility);
		expect(addSource).toHaveBeenCalledTimes(1);
		manager.setBoundaryTiles(null);
		const untiled = collection({ 0: 1 });
		manager.paintBoundaries(
			untiled,
			valuePaint(["get", "value"]),
			visibility,
		);
		expect(addSource).toHaveBeenLastCalledWith("location-wards", {
			type: "geojson",
			data: untiled,
		});
	});

	it("keeps the old release drawn until the new release's tiles load", () => {
		vi.stubGlobal("window", {
			location: { href: "http://localhost:3000/atlas" },
		});
		const map = createMap();
		let onData: ((event: unknown) => void) | undefined;
		map.on.mockImplementation((event: string, handler: unknown) => {
			if (event === "sourcedata")
				onData = handler as (event: unknown) => void;
		});
		let loaded = false;
		(map as any).isSourceLoaded = () => loaded;
		const addLayer = vi.spyOn(map, "addLayer");
		const removeSource = vi.spyOn(map, "removeSource");
		const manager = new LayerManager(map as any);
		const tiles = (href: string) => ({
			href,
			minZoom: 0,
			maxZoom: 12,
			codeKey: "WD26CD" as any,
			ids: new Map([["E001", 1]]),
		});
		const data = collection({ 0: 10 });
		data.features[0].properties = { WD26CD: "E001", value: 10 };
		data.features[0].geometry = null;
		const paint = valuePaint(["get", "value"]);

		manager.setBoundaryTiles(tiles("/a.pmtiles"));
		manager.paintBoundaries(data, paint, visibility);
		manager.setBoundaryTiles(tiles("/b.pmtiles"));
		manager.paintBoundaries({ ...data }, paint, visibility);

		expect(removeSource).not.toHaveBeenCalled();
		expect(manager.boundaryLayerIds().source).toBe("location-wards-next");
		expect(addLayer.mock.calls.at(-2)).toEqual([
			expect.objectContaining({ id: "wards-fill-next" }),
			"wards-fill",
		]);

		onData?.({ sourceId: "location-wards-next" });
		loaded = true;
		map.setFeatureState.mockClear();
		onData?.({ sourceId: "location-wards-next", tile: {} });
		// The old release is parked, held hidden with its tiles kept, and the
		// new one shown in the same frame.
		expect(removeSource).not.toHaveBeenCalled();
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", id: 1, sourceLayer: "boundaries" },
			{ held: true },
		);
		expect(map.setFeatureState).toHaveBeenLastCalledWith(
			{ source: "location-wards-next", id: 1, sourceLayer: "boundaries" },
			{ held: false },
		);
		expect(map.sources.has("location-wards-next")).toBe(true);
	});

	it("draws a parked release again without adding its source", () => {
		vi.stubGlobal("window", {
			location: { href: "http://localhost:3000/atlas" },
		});
		const map = createMap();
		const handlers = new Map<string, (event: unknown) => void>();
		map.on.mockImplementation((event: string, handler: unknown) => {
			handlers.set(event, handler as (event: unknown) => void);
		});
		(map as any).isSourceLoaded = () => true;
		const addSource = vi.spyOn(map, "addSource");
		const removeSource = vi.spyOn(map, "removeSource");
		const manager = new LayerManager(map as any);
		const tiles = (href: string) => ({
			href,
			minZoom: 0,
			maxZoom: 12,
			codeKey: "WD26CD" as any,
			ids: new Map([["E001", 1]]),
		});
		const data = collection({ 0: 10 });
		data.features[0].properties = { WD26CD: "E001", value: 10 };
		data.features[0].geometry = null;
		const paint = valuePaint(["get", "value"]);

		manager.setBoundaryTiles(tiles("/a.pmtiles"));
		manager.paintBoundaries(data, paint, visibility);
		manager.setBoundaryTiles(tiles("/b.pmtiles"));
		manager.paintBoundaries({ ...data }, paint, visibility);
		handlers.get("sourcedata")?.({
			sourceId: "location-wards-next",
			tile: {},
		});
		expect(addSource).toHaveBeenCalledTimes(2);

		manager.setBoundaryTiles(tiles("/a.pmtiles"));
		manager.paintBoundaries({ ...data }, paint, visibility);
		expect(addSource).toHaveBeenCalledTimes(2);
		expect(manager.boundaryLayerIds().source).toBe("location-wards");
		expect(map.moveLayer).toHaveBeenCalledWith(
			"wards-fill",
			"wards-fill-next",
		);
		// The cached tiles raise no tile event, so a frame drops the old one.
		map.setFeatureState.mockClear();
		handlers.get("render")?.({});
		expect(removeSource).not.toHaveBeenCalled();
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards-next", id: 1, sourceLayer: "boundaries" },
			{ held: true },
		);
		expect(map.setFeatureState).toHaveBeenLastCalledWith(
			{ source: "location-wards", id: 1, sourceLayer: "boundaries" },
			{ held: false },
		);
	});

	it("sets new values on the same boundaries as feature state", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const paint = valuePaint([
			"interpolate",
			["linear"],
			["get", "value"],
			0,
			"#000",
			10,
			"#fff",
		]);

		manager.paintBoundaries(
			collection({ 0: 1, 1: 2, 2: 3 }),
			paint,
			visibility,
		);
		const setData = map.sources.get("location-wards")!.setData;
		map.setFeatureState.mockClear();
		manager.paintBoundaries(
			collection({ 0: 7, 1: 8, 2: 9 }),
			paint,
			visibility,
		);

		expect(setData).not.toHaveBeenCalled();
		expect(map.setFeatureState).toHaveBeenCalledTimes(3);
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", id: 1 },
			{ outsideDataset: false, value: 8 },
		);
		expect(lastPaint(map, "fill-color")).toEqual([
			"interpolate",
			["linear"],
			["feature-state", "value"],
			0,
			"#000",
			10,
			"#fff",
		]);
		expect(lastPaint(map, "line-opacity")).toEqual(outlined(0.05));
	});

	it("only writes the feature state that changed", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const paint = valuePaint(["get", "value"]);

		manager.paintBoundaries(
			collection({ 0: 1, 1: 2, 2: 3 }),
			paint,
			visibility,
		);
		map.setFeatureState.mockClear();
		manager.paintBoundaries(
			collection({ 0: 1, 1: 5, 2: 3 }),
			paint,
			visibility,
		);

		expect(map.setFeatureState).toHaveBeenCalledTimes(1);
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", id: 1 },
			{ outsideDataset: false, value: 5 },
		);
	});

	it("hides the boundaries a dataset leaves out instead of re-uploading", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const paint = valuePaint(["get", "value"]);

		manager.paintBoundaries(
			collection({ 0: 1, 1: 2, 2: 3 }),
			paint,
			visibility,
		);
		const setData = map.sources.get("location-wards")!.setData;
		manager.paintBoundaries(collection({ 0: 4, 2: 5 }), paint, visibility);

		expect(setData).not.toHaveBeenCalled();
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", id: 1 },
			{ outsideDataset: true },
		);
		const hiddenOpacity = (opacity: unknown) => [
			"case",
			["boolean", ["feature-state", "outsideDataset"], false],
			0,
			opacity,
		];
		expect(lastPaint(map, "line-opacity")).toEqual(
			hiddenOpacity(outlined(0.05)),
		);
		expect(lastPaint(map, "fill-opacity")).toEqual(
			hiddenOpacity([
				"case",
				["boolean", ["feature-state", "hover"], false],
				0.348,
				0.6,
			]),
		);
	});

	it("uploads boundaries the source does not already hold", () => {
		const map = createMap();
		const manager = new LayerManager(map as any);
		const paint = valuePaint(["get", "value"]);

		manager.paintBoundaries(collection({ 0: 1 }), paint, visibility);
		const setData = map.sources.get("location-wards")!.setData;
		const wider = collection({ 0: 1, 1: 2 });
		manager.paintBoundaries(wider, paint, visibility);

		expect(setData).toHaveBeenCalledWith(wider);
		expect(lastPaint(map, "fill-opacity")).toEqual([
			"case",
			["boolean", ["feature-state", "hover"], false],
			0.348,
			0.6,
		]);
	});
});
