import type { ColorTheme } from "@/lib/types/mapOptions";
import { hexToRgb } from "./interpolation";

const themeDefinitions = [
	{
		id: "viridis" as ColorTheme,
		label: "Viridis",
		colors: ["#440154", "#31688e", "#35b779", "#fde724"],
	},
	{
		id: "plasma" as ColorTheme,
		label: "Plasma",
		colors: ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"],
	},
	{
		id: "redblue" as ColorTheme,
		label: "Red-Blue",
		// The shades of the New York Times' 2016 precinct results map.
		colors: [
			"#aa3939",
			"#cd4b4b",
			"#db7272",
			"#f2a0a0",
			"#fad4d4",
			"#eeece9",
			"#cee0ee",
			"#93bde0",
			"#669ec9",
			"#3175ad",
			"#2f5c83",
		],
	},
	{
		id: "ryg" as ColorTheme,
		label: "Red-Yellow-Green",
		colors: ["#d73027", "#fee08b", "#1a9850"],
	},
	{
		id: "turbo" as ColorTheme,
		label: "Turbo",
		colors: [
			"#30123b",
			"#4662d7",
			"#35aaf8",
			"#1ae4b6",
			"#72fe5e",
			"#c8ef34",
			"#faba39",
			"#f66b19",
			"#ca2a04",
			"#7a0403",
		],
	},
	{
		id: "spectral" as ColorTheme,
		label: "Spectral",
		colors: [
			"#9e0142",
			"#d53e4f",
			"#f46d43",
			"#fdae61",
			"#fee08b",
			"#e6f598",
			"#abdda4",
			"#66c2a5",
			"#3288bd",
			"#5e4fa2",
		],
	},
];

type RGB = [number, number, number];

// Pre-parse hex stops to RGB tuples once at module load — avoids regex on every feature render
const themeRgb = themeDefinitions.map((t) => ({
	...t,
	rgbColors: t.colors.map((hex): RGB => {
		const { r, g, b } = hexToRgb(hex);
		return [r, g, b];
	}),
}));

export const themes = themeDefinitions.map((t) => ({
	...t,
	gradient: `linear-gradient(90deg, ${t.colors.join(", ")})`,
}));

export function getThemeColor(
	normalizedValue: number,
	themeId: string = "viridis",
) {
	const theme = themeRgb.find((t) => t.id === themeId) ?? themeRgb[0];
	const colors = theme.rgbColors;
	const clamped = isNaN(normalizedValue)
		? 0
		: Math.max(0, Math.min(1, normalizedValue));
	const index = clamped * (colors.length - 1);
	const lower = Math.floor(index);
	const upper = Math.ceil(index);
	if (lower === upper) {
		const [r, g, b] = colors[lower];
		return `rgb(${r}, ${g}, ${b})`;
	}
	const factor = index - lower;
	const [r1, g1, b1] = colors[lower];
	const [r2, g2, b2] = colors[upper];
	return `rgb(${Math.round(r1 + factor * (r2 - r1))}, ${Math.round(g1 + factor * (g2 - g1))}, ${Math.round(b1 + factor * (b2 - b1))})`;
}

export function getColor(normalisedValue: number, themeId: string = "viridis") {
	return getThemeColor(1 - normalisedValue, themeId);
}
