import { useState } from "react";
import { hexToRgb, lightenHex } from "@/lib/map/colorScale/interpolation";

export function useCardAccent(
	accentColor: string | null,
	isActive: boolean,
	isDark: boolean,
) {
	const [hovered, setHovered] = useState(false);

	let style: React.CSSProperties = {};
	if (accentColor && (isActive || hovered)) {
		style = { borderColor: lightenHex(accentColor, 0.45) };
		if (isActive) {
			const { r, g, b } = hexToRgb(accentColor);
			style.backgroundColor = isDark
				? `rgba(${r}, ${g}, ${b}, 0.12)`
				: `rgba(${r}, ${g}, ${b}, 0.06)`;
		}
	}

	const onMouseEnter = () => setHovered(true);
	const onMouseLeave = () => setHovered(false);

	return { style, onMouseEnter, onMouseLeave, isHovered: hovered };
}

export function chartHeadingClass(isDark: boolean) {
	return `text-xs font-bold ${isDark ? "text-gray-200" : "text-gray-800/90"}`;
}

export function cardClass(isActive: boolean, isDark: boolean, extra?: string) {
	const state = isActive
		? isDark
			? "bg-white/10"
			: "bg-white/60"
		: isDark
			? "bg-white/5 border-white/10"
			: "bg-white/60 border-gray-200/80";
	// Containment keeps a card's relayout inside the card, so a hover that
	// updates every card does not re-lay out the whole page. The active
	// card's colours follow the hovered area, so fading them would repaint
	// it for every frame of the fade on each hover: only the pointer's own
	// card hover fades.
	return [
		"p-2 rounded-lg cursor-pointer overflow-hidden relative border-2 w-full flex flex-col text-left [contain:content]",
		isActive
			? null
			: "transition-colors duration-150 has-[[data-no-data]]:opacity-55",
		state,
		extra,
	]
		.filter(Boolean)
		.join(" ");
}
