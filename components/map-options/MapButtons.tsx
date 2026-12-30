"use client";
import { Layers, Minus, Plus, Share, Sun } from "lucide-react";
import {
	useCallback,
	useRef,
	useState,
	type ComponentType,
	type SVGProps,
} from "react";
import { MoonIcon } from "@/components/navigation/icons";
import { GlassBox, menuClass } from "@/components/panels/GlassBox";
import { useIsDark } from "@/lib/context/ThemeContext";
import type { MapOptions } from "@/lib/types/mapOptions";
import { useDismiss } from "@/lib/ui/useDismiss";
import { LayerOptions } from "./LayerOptions";
import type { MapOptionsChangeHandler } from "./types";
import { useMapOptionsControls } from "./useMapOptionsControls";

/** A square map control named by its icon, and on hover. */
function MapButton({
	label,
	icon: Icon,
	onClick,
	expanded,
	large,
}: {
	label: string;
	icon: ComponentType<SVGProps<SVGSVGElement>>;
	onClick: () => void;
	/** Whether the menu it opens is open, for one that opens a menu. */
	expanded?: boolean;
	large?: boolean;
}) {
	const isDark = useIsDark();
	return (
		<button
			type="button"
			aria-label={label}
			title={label}
			aria-expanded={expanded}
			onClick={onClick}
			className={`grid cursor-pointer place-items-center rounded-[9px] transition-colors ${large ? "size-11" : "size-9"} ${
				isDark
					? `text-gray-300 hover:bg-white/10 ${expanded ? "bg-white/10" : ""}`
					: `text-slate-700 hover:bg-slate-900/6 ${expanded ? "bg-slate-900/6" : ""}`
			}`}
		>
			<Icon className="size-4.5" strokeWidth={1.8} />
		</button>
	);
}

/** The map's controls, in a column. Touch screens zoom by pinching. */
export function MapButtons({
	onZoomIn,
	onZoomOut,
	onMapOptionsChange,
	mapOptions,
	onExport,
	touch = false,
}: {
	onZoomIn: () => void;
	onZoomOut: () => void;
	onMapOptionsChange: MapOptionsChangeHandler;
	mapOptions: MapOptions;
	onExport: () => void;
	touch?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, ref, close);
	const isDark = useIsDark();
	const controls = useMapOptionsControls(mapOptions, onMapOptionsChange);

	return (
		<div ref={ref} className="relative">
			<GlassBox className="w-fit p-[3px]">
				{!touch && (
					<>
						<MapButton
							label="Zoom in"
							icon={Plus}
							onClick={onZoomIn}
						/>
						<MapButton
							label="Zoom out"
							icon={Minus}
							onClick={onZoomOut}
						/>
					</>
				)}
				<MapButton
					label="Map layers and colours"
					icon={Layers}
					expanded={open}
					onClick={() => setOpen(!open)}
					large={touch}
				/>
				{!touch && (
					<MapButton
						label={isDark ? "Light map" : "Dark map"}
						icon={isDark ? Sun : MoonIcon}
						onClick={() =>
							controls.selectBaseStyle(
								isDark ? "positron" : "darkMatter",
							)
						}
					/>
				)}
				<MapButton
					label="Save the map as an image"
					icon={Share}
					onClick={onExport}
					large={touch}
				/>
			</GlassBox>
			{open && (
				<div
					role="group"
					aria-label="Map layers and colours"
					className={`pointer-events-auto absolute bottom-0 w-64 p-3 text-[13px] ${touch ? "right-full mr-2" : "left-full ml-2"} ${menuClass(isDark)}`}
				>
					<LayerOptions controls={controls} />
				</div>
			)}
		</div>
	);
}
