"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import { Card } from "@/components/docs/Page";
import { rankingLinkClass } from "@/components/maps/RankingRowView";
import type {
	Bounds,
	MapKeyEntry,
	RankingMapArea,
	RankingMapData,
} from "@/lib/atlas/rankingMap";
import { MAP_CONFIG } from "@/lib/config/map";
import { boundaryArchiveAsset } from "@/lib/data/boundaries/catalog";
import { pmtilesURL } from "@/lib/map/tilesUrl";
import { useSiteIsDark } from "@/lib/ui/siteTheme";

const SOURCE_LAYER = "boundaries";
const sourceId = (tiles: number) => `ranking-${tiles}`;

/** One hue, highest first: the highest stands out most from each basemap. */
const SHADES = {
	light: ["#0e3d7e", "#1b64be", "#338ced", "#6aabf1", "#9dc8f7", "#cce3fd"],
	dark: ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#1b64be", "#0e3d7e"],
} as const;

/** The shade of a step, spread over the ramp where there are few steps. */
const shadeOf = (step: number, steps: number, isDark: boolean) => {
	const ramp = isDark ? SHADES.dark : SHADES.light;
	return ramp[
		steps < 2 ? 1 : Math.round((step * (ramp.length - 1)) / (steps - 1))
	]!;
};

type Hover = {
	area: RankingMapArea;
	x: number;
	y: number;
	/** Whether it opens to the left, to stay on the map. */
	flipX: boolean;
	flipY: boolean;
	/** Opened by a tap, so it stays and holds the area's link. */
	tapped: boolean;
};

/**
 * A ranking on a map: every area shaded by its value, or by the party that
 * won it, with its name, value and rank under the pointer. The table below it
 * holds the same figures, for readers who cannot use the map.
 */
export default function RankingMap({
	url,
	bounds,
	label,
	total,
	keyTitle,
	valueLabel,
	entries,
	note,
}: {
	/** Where the areas load from. */
	url: string;
	bounds: Bounds;
	label: string;
	/** How many areas are ranked. */
	total: number;
	keyTitle: string;
	/** What the ranked value measures. */
	valueLabel: string;
	entries: MapKeyEntry[];
	note?: string;
}) {
	const container = useRef<HTMLDivElement>(null);
	const router = useRouter();
	const isDark = useSiteIsDark();
	const [hover, setHover] = useState<Hover | null>(null);
	const [state, setState] = useState<"loading" | "ready" | "failed">(
		"loading",
	);

	const colours = entries.map(
		({ colour }, index) => colour ?? shadeOf(index, entries.length, isDark),
	);
	// Keeps the map from being rebuilt when the page passes an equal key.
	const palette = colours.join(" ");

	useEffect(() => {
		let engine: MapLibreMap | undefined;
		const abort = new AbortController();
		const fills = palette.split(" ");

		const draw = (map: MapLibreMap, { tiles, areas }: RankingMapData) => {
			// Below the basemap's labels, so places can still be read.
			const labels = map
				.getStyle()
				.layers.find(({ type }) => type === "symbol")?.id;
			const byShape = new Map(
				areas.map((area) => [area.shape.join("/"), area]),
			);
			// The main boundaries are drawn last, so they lie on top.
			const order = tiles.map((_, index) => index).reverse();
			for (const index of order) {
				const source = sourceId(index);
				const { href, minZoom, maxZoom } = tiles[index]!;
				map.addSource(source, {
					type: "vector",
					url: pmtilesURL(
						boundaryArchiveAsset(href),
						window.location.href,
					),
					minzoom: minZoom,
					maxzoom: maxZoom,
				});
				map.addLayer(
					{
						id: `${source}-fill`,
						type: "fill",
						source,
						"source-layer": SOURCE_LAYER,
						paint: {
							"fill-color": [
								"to-color",
								["feature-state", "colour"],
								"rgba(0,0,0,0)",
							],
							"fill-opacity": 0.85,
						},
					},
					labels,
				);
				map.addLayer(
					{
						id: `${source}-line`,
						type: "line",
						source,
						"source-layer": SOURCE_LAYER,
						paint: {
							"line-color": isDark ? "#14161b" : "#ffffff",
							"line-opacity": [
								"case",
								["to-boolean", ["feature-state", "colour"]],
								0.7,
								0,
							],
							// Thousands of wards seen at once would be all line.
							"line-width": [
								"interpolate",
								["linear"],
								["zoom"],
								5,
								areas.length > 1000 ? 0 : 0.4,
								9,
								1,
							],
						},
					},
					labels,
				);
			}
			for (const index of order)
				map.addLayer({
					id: `${sourceId(index)}-hover`,
					type: "line",
					source: sourceId(index),
					"source-layer": SOURCE_LAYER,
					paint: {
						"line-color": isDark ? "#ffffff" : "#0f172a",
						"line-width": 2,
						"line-opacity": [
							"case",
							["boolean", ["feature-state", "hover"], false],
							1,
							0,
						],
					},
				});
			for (const { shape, key } of areas)
				map.setFeatureState(
					{
						source: sourceId(shape[0]),
						sourceLayer: SOURCE_LAYER,
						id: shape[1],
					},
					{ colour: fills[key]! },
				);

			const layers = order.map((index) => `${sourceId(index)}-fill`);
			const areaAt = ({ point }: MapMouseEvent) => {
				for (const feature of map.queryRenderedFeatures(point, {
					layers,
				})) {
					const tilesIndex = feature.source.slice(
						sourceId(0).length - 1,
					);
					const area = byShape.get(`${tilesIndex}/${feature.id}`);
					if (area) return area;
				}
				return null;
			};
			let current: RankingMapArea | null = null;
			const outline = (area: RankingMapArea | null) => {
				if (area === current) return;
				for (const [target, on] of [
					[current, false],
					[area, true],
				] as const)
					if (target)
						map.setFeatureState(
							{
								source: sourceId(target.shape[0]),
								sourceLayer: SOURCE_LAYER,
								id: target.shape[1],
							},
							{ hover: on },
						);
				current = area;
			};
			const show = (event: MapMouseEvent, tapped: boolean) => {
				const area = areaAt(event);
				outline(area);
				map.getCanvas().style.cursor = area?.href ? "pointer" : "";
				const { clientWidth, clientHeight } = map.getContainer();
				const { x, y } = event.point;
				setHover(
					area && {
						area,
						x,
						y,
						flipX: x > clientWidth / 2,
						flipY: y > clientHeight / 2,
						tapped,
					},
				);
				return area;
			};
			const clear = () => {
				outline(null);
				setHover(null);
			};
			// A finger has no hover: a tap shows the area and its link.
			let touched = false;
			map.on("touchstart", () => {
				touched = true;
			});
			map.on("mousemove", (event) => {
				if (!touched) show(event, false);
			});
			map.on("mouseout", () => {
				if (!touched) clear();
			});
			map.on("movestart", clear);
			map.on("click", (event) => {
				const area = show(event, touched);
				if (!touched && area?.href) router.push(area.href);
				touched = false;
			});
		};

		void (async () => {
			try {
				const [{ Map: Engine, NavigationControl }, data] =
					await Promise.all([
						import("@/lib/map/maplibre"),
						fetch(url, { signal: abort.signal }).then(
							async (response) => {
								if (!response.ok)
									throw new Error(String(response.status));
								return (await response.json()) as RankingMapData;
							},
						),
					]);
				if (abort.signal.aborted || !container.current) return;
				const map = new Engine({
					container: container.current,
					style: isDark ? MAP_CONFIG.darkStyle : MAP_CONFIG.style,
					bounds,
					fitBoundsOptions: { padding: 24 },
					maxBounds: MAP_CONFIG.maxBounds,
					attributionControl: { compact: true },
					cooperativeGestures: true,
					dragRotate: false,
					pitchWithRotate: false,
				});
				engine = map;
				map.touchZoomRotate.disableRotation();
				map.addControl(
					new NavigationControl({ showCompass: false }),
					"top-right",
				);
				map.on("load", () => {
					// Folded behind its button, so it leaves the map clear.
					map.getContainer()
						.querySelector(".maplibregl-ctrl-attrib")
						?.classList.remove("maplibregl-compact-show");
					draw(map, data);
					setState("ready");
				});
			} catch {
				if (!abort.signal.aborted) setState("failed");
			}
		})();
		return () => {
			abort.abort();
			engine?.remove();
			setHover(null);
		};
	}, [url, bounds, palette, isDark, router]);

	return (
		<Card className="self-start p-2">
			<div className="relative">
				<div
					ref={container}
					role="region"
					aria-label={`Map of ${label}`}
					className="h-[460px] w-full overflow-hidden rounded bg-page-deep sm:h-[640px] lg:h-[720px]"
				/>
				{state !== "ready" && (
					<p
						role="status"
						className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-[14px] text-slate-500"
					>
						{state === "loading"
							? "Loading the map…"
							: "The map could not be loaded. Every figure is in the table below."}
					</p>
				)}
				<div className="px-2 pt-3 pb-1 sm:absolute sm:bottom-3 sm:left-3 sm:max-w-[240px] sm:rounded-md sm:px-3 sm:py-2.5 sm:border sm:border-slate-900/10 sm:bg-white/85 sm:shadow-sm sm:backdrop-blur-md">
					<p className="text-[12px] font-semibold text-slate-700">
						{keyTitle}
					</p>
					<ul className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-1">
						{entries.map((entry, index) => (
							<li
								key={entry.label}
								className="flex items-center gap-2 text-[12px] tabular-nums text-slate-600"
							>
								<span
									aria-hidden
									className="h-3 w-3 shrink-0 rounded-[3px]"
									style={{ background: colours[index] }}
								/>
								{entry.label}
							</li>
						))}
					</ul>
				</div>
				{hover && (
					<div
						className={`absolute z-10 w-max max-w-[240px] rounded-md border border-slate-900/10 bg-white/90 px-3 py-2 text-[13px] text-slate-700 shadow-md backdrop-blur-md ${hover.tapped ? "" : "pointer-events-none"}`}
						style={{
							left: hover.x,
							top: hover.y,
							transform: `translate(${hover.flipX ? "calc(-100% - 14px)" : "14px"}, ${hover.flipY ? "calc(-100% - 14px)" : "14px"})`,
						}}
					>
						<p className="font-medium text-slate-900">
							{hover.tapped && hover.area.href ? (
								<Link
									href={hover.area.href}
									className={rankingLinkClass}
								>
									{hover.area.name}
								</Link>
							) : (
								hover.area.name
							)}
						</p>
						{hover.area.note && (
							<p className="text-slate-500">{hover.area.note}</p>
						)}
						<p className="mt-1 text-[18px] leading-tight font-semibold tabular-nums text-slate-900">
							{hover.area.winner ?? hover.area.value}
						</p>
						{hover.area.winner && (
							<p className="mt-0.5 text-slate-500">
								{valueLabel}: {hover.area.value}
							</p>
						)}
						<p className="mt-0.5 text-slate-500">
							Rank {hover.area.rank.toLocaleString("en-GB")} of{" "}
							{total.toLocaleString("en-GB")}
						</p>
					</div>
				)}
			</div>
			{note && (
				<p className="px-2 pt-3 pb-1 text-[13px] text-slate-500">
					{note}
				</p>
			)}
		</Card>
	);
}
