"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap } from "maplibre-gl";
import { MAP_CONFIG } from "@/lib/config/map";
import { useSiteIsDark } from "@/lib/ui/siteTheme";
import {
	decodeOutline,
	type BoundingBox,
	type Outline,
} from "@uk-data-atlas/catalogue/place-profile";

export type PlaceShape = {
	code: string;
	name: string;
	outline: Outline;
	/** Its fill, where shapes are told apart; else its geography's. */
	colour?: string;
	/** Where clicking the shape goes, for a place with a page of its own. */
	href?: string;
};

/** Each kind of area's fill, so a page's map says what it shows. */
export const GEOGRAPHY_COLOURS: Record<string, string> = {
	localAuthority: "#2563eb",
	constituency: "#dc2626",
	ward: "#16a34a",
	parish: "#9333ea",
	majorTownAndCity: "#ea580c",
	policeForceArea: "#0891b2",
	builtUpArea: "#c026d3",
};

/**
 * A place drawn over the basemap: one outline for an area, or each member's
 * outline for a named place, each of which links to its own page.
 */
export default function PlaceMap({
	shapes,
	bbox,
	label,
	geography,
	marker,
}: {
	shapes: PlaceShape[];
	bbox: BoundingBox;
	label: string;
	/** The geography drawn, which picks its colour. */
	geography: string;
	/** A point to mark, as longitude and latitude. */
	marker?: [number, number];
}) {
	const container = useRef<HTMLDivElement>(null);
	const router = useRouter();
	const isDark = useSiteIsDark();

	useEffect(() => {
		let map: MapLibreMap | undefined;
		let cancelled = false;
		void import("maplibre-gl").then(({ Map }) => {
			if (cancelled || !container.current) return;
			map = new Map({
				container: container.current,
				style: isDark ? MAP_CONFIG.darkStyle : MAP_CONFIG.style,
				bounds: bbox,
				// The credit line covers the bottom of a narrow map.
				fitBoundsOptions: {
					padding: { top: 32, right: 32, bottom: 56, left: 32 },
				},
				maxBounds: MAP_CONFIG.maxBounds,
				attributionControl: { compact: true },
				cooperativeGestures: true,
			});
			const features = shapes.map((shape, id) => ({
				type: "Feature" as const,
				id,
				properties: {
					code: shape.code,
					name: shape.name,
					href: shape.href ?? "",
					colour:
						shape.colour ??
						GEOGRAPHY_COLOURS[geography] ??
						"#2563eb",
				},
				geometry: {
					type: "MultiPolygon" as const,
					coordinates: decodeOutline(shape.outline),
				},
			}));
			const single = shapes.length === 1;
			// Told apart by colour, and small when the places are far apart.
			const coloured = shapes.some(({ colour }) => colour);
			map.on("load", () => {
				if (!map) return;
				map.addSource("place", {
					type: "geojson",
					data: { type: "FeatureCollection", features },
				});
				map.addLayer({
					id: "place-fill",
					type: "fill",
					source: "place",
					paint: {
						"fill-color": ["get", "colour"],
						"fill-opacity": [
							"case",
							["boolean", ["feature-state", "hover"], false],
							coloured ? 0.65 : 0.45,
							coloured ? 0.45 : 0.25,
						],
					},
				});
				map.addLayer({
					id: "place-line",
					type: "line",
					source: "place",
					paint: {
						// The atlas's own borders are faint lines.
						"line-color": coloured
							? ["get", "colour"]
							: isDark
								? "#fff"
								: "#000",
						"line-width": coloured ? 1.5 : 1,
						"line-opacity": coloured ? 1 : isDark ? 0.15 : 0.05,
					},
				});
				if (marker) {
					map.addSource("marker", {
						type: "geojson",
						data: {
							type: "Feature",
							properties: {},
							geometry: { type: "Point", coordinates: marker },
						},
					});
					map.addLayer({
						id: "marker",
						type: "circle",
						source: "marker",
						paint: {
							"circle-radius": 7,
							"circle-color": isDark ? "#f1f3f6" : "#0f172a",
							"circle-stroke-color": isDark ? "#14161b" : "#fff",
							"circle-stroke-width": 2,
						},
					});
				}
				if (single) return;
				let hovered: number | undefined;
				map.on("mousemove", "place-fill", (event) => {
					const feature = event.features?.[0];
					if (!map || feature?.id === undefined) return;
					if (hovered !== undefined)
						map.setFeatureState(
							{ source: "place", id: hovered },
							{ hover: false },
						);
					hovered = Number(feature.id);
					map.setFeatureState(
						{ source: "place", id: hovered },
						{ hover: true },
					);
					map.getCanvas().style.cursor = feature.properties.href
						? "pointer"
						: "";
					map.getCanvas().title = String(feature.properties.name);
				});
				map.on("mouseleave", "place-fill", () => {
					if (!map) return;
					if (hovered !== undefined)
						map.setFeatureState(
							{ source: "place", id: hovered },
							{ hover: false },
						);
					hovered = undefined;
					map.getCanvas().style.cursor = "";
					map.getCanvas().title = "";
				});
				map.on("click", "place-fill", (event) => {
					const href = event.features?.[0]?.properties.href;
					if (href) router.push(String(href));
				});
			});
		});
		return () => {
			cancelled = true;
			map?.remove();
		};
	}, [shapes, bbox, router, geography, marker, isDark]);

	return (
		<div
			ref={container}
			role="img"
			aria-label={`Map of ${label}`}
			className="h-[320px] w-full overflow-hidden rounded-md bg-page-deep sm:h-[400px]"
		/>
	);
}
