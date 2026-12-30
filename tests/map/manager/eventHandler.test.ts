import { describe, expect, it, vi } from "vitest";
import { EventHandler } from "@/lib/map/manager/eventHandler";

function createMap() {
	return {
		getCanvas: () => ({ style: { cursor: "" } }),
		on: vi.fn(),
		off: vi.fn(),
		getSource: vi.fn(),
		getLayer: vi.fn(),
		queryRenderedFeatures: vi.fn(),
		setFeatureState: vi.fn(),
	};
}

describe("EventHandler", () => {
	it("updates the council without changing the hovered ITL region", () => {
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		map.getLayer.mockReturnValue({});
		map.queryRenderedFeatures
			.mockReturnValueOnce([
				{ properties: { code: "E08000001", name: "Bolton" } },
			])
			.mockReturnValueOnce([
				{ properties: { code: "E08000002", name: "Bury" } },
			])
			.mockReturnValueOnce([
				{ properties: { code: "E08000002", name: "Bury" } },
			])
			.mockReturnValue([]);
		const onAreaHover = vi.fn();
		const onAreaClick = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaHover,
			onAreaClick,
			onLocationChange: () => {},
		});
		const data = { gdpMillionGbp: 120 };
		handler.setupEventHandlers({ TLD31: data }, "ITL325CD");
		const features = [
			{ id: 1, properties: { code: "TLD31", name: "Region" } },
		];
		const point = { x: 12, y: 34 };
		for (let move = 0; move < 3; move += 1)
			(handler as any).handleMouseMove(features, point);
		const region = { type: "itl3", code: "TLD31", data };
		expect(onAreaHover).toHaveBeenCalledTimes(2);
		expect(onAreaHover).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				...region,
				localAuthority: expect.objectContaining({ code: "E08000001" }),
			}),
		);
		expect(onAreaHover).toHaveBeenLastCalledWith(
			expect.objectContaining({
				...region,
				localAuthority: expect.objectContaining({ code: "E08000002" }),
			}),
		);
		expect(map.setFeatureState).toHaveBeenCalledTimes(1);
		expect(map.queryRenderedFeatures).toHaveBeenCalledWith(point, {
			layers: ["atlas-local-authority-lookup"],
		});

		(handler as any).handleMouseMove(features, point);
		expect(onAreaHover).toHaveBeenCalledTimes(3);
		expect(onAreaHover.mock.lastCall?.[0]).not.toHaveProperty(
			"localAuthority",
		);

		map.queryRenderedFeatures.mockReturnValue([
			{ properties: { code: "E08000002" } },
		]);
		const click = map.on.mock.calls.find(
			([event]) => event === "click",
		)?.[2];
		click({ features, point });
		expect(onAreaClick).toHaveBeenCalledWith(
			expect.objectContaining({
				...region,
				localAuthority: expect.objectContaining({ code: "E08000002" }),
			}),
		);
	});

	it("selects a tile by its code and name and addresses its source layer", () => {
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		const onAreaClick = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaClick,
			onLocationChange: () => {},
		});
		handler.setupEventHandlers({ E001: { value: 10 } }, "WD24CD");
		const click = map.on.mock.calls.find(
			([event]) => event === "click",
		)?.[2] as (event: unknown) => void;
		click({
			features: [
				{ id: 12, properties: { code: "E001", name: "Test ward" } },
			],
		});
		expect(onAreaClick).toHaveBeenCalledWith(
			expect.objectContaining({
				code: "E001",
				name: "Test ward",
				type: "ward",
				boundaryYear: 2024,
				data: { value: 10 },
			}),
		);
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", sourceLayer: "boundaries", id: 12 },
			{ selected: true },
		);
	});

	it("keeps boundary handlers attached for repeated updates of the same dataset", () => {
		const map = createMap();
		const handler = new EventHandler(map as any, {
			onLocationChange: () => {},
		});
		const data = { E09000001: { value: 10 } };

		handler.setupEventHandlers(data, "LAD24CD");
		handler.setupEventHandlers(data, "LAD24CD");

		expect(map.on).toHaveBeenCalledTimes(3);
		expect(map.off).not.toHaveBeenCalled();
	});

	it("reattaches handlers when the boundary code property changes", () => {
		const map = createMap();
		const handler = new EventHandler(map as any, {
			onLocationChange: () => {},
		});
		const data = { E09000001: { value: 10 } };

		handler.setupEventHandlers(data, "LAD24CD");
		handler.setupEventHandlers(data, "WD24CD");

		expect(map.on).toHaveBeenCalledTimes(6);
		expect(map.off).toHaveBeenCalledTimes(3);
	});

	it("follows the boundary layers to a new release", () => {
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		let ids = {
			source: "location-wards",
			fill: "wards-fill",
			line: "wards-line",
		};
		const handler = new EventHandler(
			map as any,
			{ onLocationChange: () => {} },
			() => ids,
			() => (ids.source === "location-wards" ? 1 : 2),
		);
		const data = { E001: { value: 10 } };
		handler.setupEventHandlers(data, "WD24CD");
		const click = map.on.mock.calls.find(
			([event]) => event === "click",
		)?.[2] as (event: unknown) => void;
		click({ features: [{ id: 1, properties: { code: "E001" } }] });

		ids = {
			source: "location-wards-next",
			fill: "wards-fill-next",
			line: "wards-line-next",
		};
		handler.setupEventHandlers(data, "WD24CD");
		expect(map.off).toHaveBeenCalledWith(
			"click",
			"wards-fill",
			expect.any(Function),
		);
		expect(map.on).toHaveBeenLastCalledWith(
			"click",
			"wards-fill-next",
			expect.any(Function),
		);
		// The outline moves to the new release's own id for the area.
		expect(map.setFeatureState).toHaveBeenCalledWith(
			{ source: "location-wards", sourceLayer: "boundaries", id: 1 },
			{ selected: false },
		);
		expect(map.setFeatureState).toHaveBeenLastCalledWith(
			{ source: "location-wards-next", sourceLayer: "boundaries", id: 2 },
			{ selected: true },
		);

		// Another geography does not hold the area, so nothing is outlined.
		handler.setupEventHandlers(data, "LAD24CD");
		expect(map.setFeatureState).toHaveBeenLastCalledWith(
			{ source: "location-wards-next", sourceLayer: "boundaries", id: 2 },
			{ selected: false },
		);
		expect(handler.hasLockedArea).toBe(true);
	});

	it("lets go of a clicked area, and follows the pointer again", () => {
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		const onAreaHover = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaHover,
			onAreaClick: vi.fn(),
			onLocationChange: () => {},
		});
		const features = [{ id: 1, properties: { LAD24CD: "E09000001" } }];
		handler.setupEventHandlers({}, "LAD24CD");
		(handler as any).handleMouseMove(features);
		expect(handler.hasLockedArea).toBe(false);
		(handler as any).handleAreaClick({ features });
		expect(handler.hasLockedArea).toBe(true);

		handler.clearAreaLock();
		expect(handler.hasLockedArea).toBe(false);
		for (const mark of ["selected", "hover"])
			expect(map.setFeatureState).toHaveBeenCalledWith(
				expect.objectContaining({ id: 1 }),
				{ [mark]: false },
			);
		(handler as any).handleMouseMove(features);
		expect(onAreaHover).toHaveBeenLastCalledWith(
			expect.objectContaining({ code: "E09000001" }),
		);
	});

	it("follows the pointer while an area is clicked, and releases it on a second click", () => {
		const map = createMap();
		const onAreaHover = vi.fn();
		const onAreaClick = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaHover,
			onAreaClick,
			onLocationChange: () => {},
		});
		const data = {
			E09000001: { value: 10 },
			E09000002: { value: 20 },
		};
		const feature = (id: number, code: string) => ({
			id,
			properties: { LAD24CD: code, LAD24NM: `Area ${id}` },
		});

		handler.setupEventHandlers(data, "LAD24CD");
		const click = map.on.mock.calls.find(
			([event]) => event === "click",
		)?.[2] as (event: { features: ReturnType<typeof feature>[] }) => void;

		click({ features: [feature(1, "E09000001")] });
		(handler as any).handleMouseMove([feature(2, "E09000002")]);
		click({ features: [feature(2, "E09000002")] });

		expect(onAreaClick).toHaveBeenCalledTimes(2);
		expect(onAreaClick).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				code: "E09000001",
				type: "localAuthority",
			}),
		);
		expect(onAreaClick).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				code: "E09000002",
				type: "localAuthority",
			}),
		);
		expect(onAreaHover).toHaveBeenCalledTimes(1);
		expect(onAreaHover).toHaveBeenLastCalledWith(
			expect.objectContaining({ code: "E09000002" }),
		);

		click({ features: [feature(2, "E09000002")] });
		expect(handler.hasLockedArea).toBe(false);
		(handler as any).handleMouseMove([feature(1, "E09000001")]);

		expect(onAreaClick).toHaveBeenCalledTimes(3);
		expect(onAreaHover).toHaveBeenCalledWith(
			expect.objectContaining({
				code: "E09000001",
				type: "localAuthority",
			}),
		);
	});

	it("ignores areas the boundary layer is hiding", () => {
		const map = createMap();
		map.getSource.mockReturnValue({});
		const onAreaHover = vi.fn();
		const onAreaClick = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaHover,
			onAreaClick,
			onLocationChange: () => {},
		});
		handler.setupEventHandlers(
			{ E09000001: { value: 10 }, E09000002: { value: 20 } },
			"LAD24CD",
		);
		const click = map.on.mock.calls.find(
			([event]) => event === "click",
		)?.[2] as (event: unknown) => void;
		const shown = {
			id: 1,
			properties: { LAD24CD: "E09000001", LAD24NM: "Shown" },
			state: { outsideDataset: false },
		};
		const hidden = {
			id: 2,
			properties: { LAD24CD: "E09000002", LAD24NM: "Hidden" },
			state: { outsideDataset: true },
		};

		(handler as any).handleMouseMove([shown]);
		(handler as any).handleMouseMove([hidden]);
		click({ features: [hidden] });

		expect(onAreaHover).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({ code: "E09000001" }),
		);
		// Moving onto a hidden area leaves the shown one.
		expect(onAreaHover).toHaveBeenLastCalledWith(null);
		expect(onAreaClick).not.toHaveBeenCalled();
		(handler as any).handleMouseMove([hidden, shown]);
		click({ features: [hidden, shown] });
		expect(onAreaHover).toHaveBeenLastCalledWith(
			expect.objectContaining({ code: "E09000001" }),
		);
		expect(onAreaClick).toHaveBeenCalledWith(
			expect.objectContaining({ code: "E09000001" }),
		);
	});

	it("stays on an area when a throttled move runs after MapLibre drops its features", () => {
		const frames: FrameRequestCallback[] = [];
		vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) =>
			frames.push(run),
		);
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		const onAreaHover = vi.fn();
		const handler = new EventHandler(map as any, {
			onAreaHover,
			onLocationChange: () => {},
		});
		handler.setupEventHandlers({ E05000001: { value: 1 } }, "WD24CD");
		const move = map.on.mock.calls.find(
			([event]) => event === "mousemove",
		)?.[2] as (event: { features?: unknown[] }) => void;
		const ward = {
			id: 7,
			properties: { code: "E05000001", name: "Ward" },
			state: {},
		};
		// MapLibre deletes `features` from the event once the listener returns.
		const dispatch = () => {
			const event: { features?: unknown[] } = { features: [ward] };
			move(event);
			delete event.features;
		};

		dispatch();
		dispatch();
		for (const run of frames.splice(0)) run(0);

		expect(onAreaHover).toHaveBeenCalledTimes(1);
		expect(onAreaHover).not.toHaveBeenCalledWith(null);
		vi.unstubAllGlobals();
	});

	it("selects an area by the first of its codes the map draws", () => {
		const map = createMap();
		map.getSource.mockReturnValue({ type: "vector" });
		const onAreaClick = vi.fn();
		const handler = new EventHandler(
			map as any,
			{ onAreaClick, onLocationChange: () => {} },
			undefined,
			(code) => (code === "E002" ? 7 : undefined),
		);
		const codesIn = vi.fn(() => ["E001", "E002"]);
		expect(handler.selectArea("ward", "Test ward", codesIn)).toBe(false);

		handler.setupEventHandlers({ E002: { value: 10 } }, "WD24CD");
		expect(handler.selectArea("localAuthority", "Test ward", codesIn)).toBe(
			false,
		);
		expect(handler.selectArea("ward", "Test ward", codesIn)).toBe(true);
		expect(codesIn).toHaveBeenLastCalledWith(2024);
		// Selecting it again leaves it selected, unlike a second click.
		expect(handler.selectArea("ward", "Test ward", codesIn)).toBe(true);
		expect(onAreaClick).toHaveBeenCalledTimes(1);
		expect(onAreaClick).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "ward",
				code: "E002",
				name: "Test ward",
				data: { value: 10 },
			}),
		);
		expect(map.setFeatureState).toHaveBeenLastCalledWith(
			expect.objectContaining({ id: 7 }),
			{ selected: true },
		);
		expect(handler.hasLockedArea).toBe(true);
	});
});
