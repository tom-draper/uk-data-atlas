"use client";

import { useEffect, useRef } from "react";
import { panelHeaderDetails } from "@components/panels/PanelHeader";
import { useIsDark } from "@/lib/context/ThemeContext";
import { areaSizeOf } from "@/lib/datasets/areaSize";
import { mapReading, mapTitle } from "@/lib/datasets/mapReading";
import type { BoundaryGeojson, Dataset, SelectedArea } from "@/lib/types";
import type { MapOptions } from "@/lib/types/mapOptions";

/** The gap left between the pointer and the tooltip. */
const OFFSET = 14;

type MapTooltipProps = {
	area: SelectedArea | null;
	dataset: Dataset | null;
	mapOptions: MapOptions;
	view: string | undefined;
	geojson: BoundaryGeojson | null;
};

/**
 * Names the area under the mouse with the figure behind its colour. It follows
 * the pointer by moving its own element, so moving within an area renders
 * nothing. A finger covers what it touches, so touches show no tooltip.
 */
export function MapTooltip({
	area,
	dataset,
	mapOptions,
	view,
	geojson,
}: MapTooltipProps) {
	const isDark = useIsDark();
	const boxRef = useRef<HTMLDivElement>(null);
	const pointerRef = useRef<{ x: number; y: number } | null>(null);

	const place = () => {
		const box = boxRef.current;
		if (!box) return;
		const pointer = pointerRef.current;
		box.style.visibility = pointer ? "visible" : "hidden";
		if (!pointer) return;
		const { offsetWidth, offsetHeight } = box;
		const x =
			pointer.x + OFFSET + offsetWidth > window.innerWidth
				? pointer.x - OFFSET - offsetWidth
				: pointer.x + OFFSET;
		const y =
			pointer.y + OFFSET + offsetHeight > window.innerHeight
				? pointer.y - OFFSET - offsetHeight
				: pointer.y + OFFSET;
		box.style.transform = `translate(${x}px, ${y}px)`;
	};

	useEffect(() => {
		const follow = (event: PointerEvent) => {
			pointerRef.current =
				event.pointerType === "touch"
					? null
					: { x: event.clientX, y: event.clientY };
			place();
		};
		window.addEventListener("pointermove", follow, { passive: true });
		window.addEventListener("pointerdown", follow, { passive: true });
		return () => {
			window.removeEventListener("pointermove", follow);
			window.removeEventListener("pointerdown", follow);
		};
	}, []);

	// New text changes the box's size, and so where it fits.
	useEffect(place);

	if (!area || !dataset) return null;
	const reading = mapReading(dataset, area.code, mapOptions, view, (code) =>
		areaSizeOf(geojson, area.type, code),
	);
	if (!reading) return null;

	const { title, subtitle } = panelHeaderDetails(null, area);
	const { name, period } = mapTitle(dataset, view);
	const muted = isDark ? "text-gray-400" : "text-slate-500";
	return (
		<div
			ref={boxRef}
			aria-hidden
			className={`pointer-events-none fixed left-0 top-0 z-[60] w-max max-w-64 rounded-md border px-3 py-2 text-[13px] leading-snug shadow-md backdrop-blur-md ${
				isDark
					? "border-white/15 bg-neutral-900/85 text-gray-100"
					: "border-slate-900/10 bg-white/90 text-slate-800"
			}`}
			style={{ visibility: "hidden" }}
		>
			<div>
				<span className="font-semibold">{title}</span>
				{subtitle && <span className={`${muted}`}> {subtitle}</span>}
			</div>
			<div className="mt-0.5">
				{reading.text ? (
					<>
						<span className="font-semibold tabular-nums">
							{reading.text}
						</span>
						{reading.label && <span> {reading.label}</span>}
					</>
				) : (
					<span className={muted}>No data</span>
				)}
			</div>
			<div className={`mt-0.5 text-[11px] ${muted}`}>
				{name}, {period}
			</div>
		</div>
	);
}
