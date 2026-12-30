import type { ReactNode } from "react";
import { BASE_MAP_STYLES } from "@/lib/config/baseMapStyles";
import { useIsDark } from "@/lib/context/ThemeContext";
import { themes } from "@/lib/map/colorScale";
import type { VisibilityToggle } from "./types";
import type { useMapOptionsControls } from "./useMapOptionsControls";

const TOGGLES: ReadonlyArray<{ label: string; option: VisibilityToggle }> = [
	{ label: "Hide data layer", option: "hideDataLayer" },
	{ label: "Hide borders", option: "hideBorders" },
	{ label: "Hide boundary layer", option: "hideBoundaryLayer" },
	{ label: "Hide panels", option: "hideOverlay" },
];

function Heading({ children }: { children: ReactNode }) {
	return <h2 className="mt-3 mb-1.5 font-semibold first:mt-0">{children}</h2>;
}

/** What the map draws, and in which colours. */
export function LayerOptions({
	controls,
}: {
	controls: ReturnType<typeof useMapOptionsControls>;
}) {
	const isDark = useIsDark();
	const { visibility, selectedTheme, selectedBaseStyle } = controls;
	const opacity = Math.round(visibility.overlayOpacity * 100);
	const picked = isDark
		? "bg-white/15 font-semibold"
		: "bg-white font-semibold shadow-sm";

	return (
		<>
			<Heading>Base map</Heading>
			<div
				className={`flex rounded-lg p-0.5 ${isDark ? "bg-white/8" : "bg-slate-900/7"}`}
			>
				{BASE_MAP_STYLES.map(({ id, label }) => (
					<button
						key={id}
						type="button"
						aria-pressed={selectedBaseStyle === id}
						onClick={() => controls.selectBaseStyle(id)}
						className={`flex-1 cursor-pointer rounded-md py-1 text-xs ${selectedBaseStyle === id ? picked : ""}`}
					>
						{label}
					</button>
				))}
			</div>
			<Heading>Colours</Heading>
			<div className="-mx-1.5">
				{themes.map(({ id, label, gradient }) => (
					<button
						key={id}
						type="button"
						aria-pressed={selectedTheme === id}
						onClick={() => controls.selectTheme(id)}
						className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs ${isDark ? "hover:bg-white/8" : "hover:bg-slate-100"} ${selectedTheme === id ? "font-semibold" : ""}`}
					>
						<span
							className="h-3 w-12 rounded-full"
							style={{ background: gradient }}
						/>
						{label}
						{selectedTheme === id && (
							<span aria-hidden className="ml-auto">
								✓
							</span>
						)}
					</button>
				))}
			</div>
			<label className="mt-3 flex items-center gap-3">
				<span className="font-semibold">Opacity</span>
				<input
					type="range"
					min={0}
					max={100}
					value={opacity}
					onChange={(event) =>
						controls.changeOpacity(Number(event.target.value))
					}
					className="min-w-0 flex-1 cursor-pointer accent-indigo-500"
				/>
				<span className="w-9 text-right text-xs tabular-nums">
					{opacity}%
				</span>
			</label>
			<div className="mt-3 grid gap-1.5">
				{TOGGLES.map(({ label, option }) => (
					<label
						key={option}
						className="flex cursor-pointer items-center gap-2 text-xs"
					>
						<input
							type="checkbox"
							checked={visibility[option]}
							onChange={() => controls.toggleVisibility(option)}
							className="size-3.5 cursor-pointer accent-indigo-500"
						/>
						{label}
					</label>
				))}
			</div>
		</>
	);
}
