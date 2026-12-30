import type { CategoryOptions, MapOptions } from "@/lib/types/mapOptions";
import { normalizeValue, hexToRgb } from "./interpolation";
import { getThemeColor, themes } from "./themes";
import {
	equal,
	featureProperty,
	lessThan,
	linearInterpolate,
	nullFallback,
	when,
	type MapExpression,
} from "../manager/expressions";

type ColorRange = { min: number; max: number };

/** Returns the theme colour used by a numeric heatmap for one value. */
export function getSequentialColorForValue(
	value: number,
	range: ColorRange,
	themeId: string,
	invertColor = true,
): string {
	const normalized = normalizeValue(value, range.min, range.max);
	return getThemeColor(invertColor ? 1 - normalized : normalized, themeId);
}

// Builds a MapLibre paint expression for numeric datasets. The source keeps the
// raw value so changing a theme or range only changes paint, rather than
// rebuilding and uploading every boundary feature.
export function getSequentialColorExpression(
	range: ColorRange,
	themeId: string,
	invertColor = true,
	property = "value",
): MapExpression {
	const theme =
		themes.find((candidate) => candidate.id === themeId) ?? themes[0];
	const colors = invertColor ? [...theme.colors].reverse() : theme.colors;
	if (range.min === range.max) {
		return nullFallback(property, "#cccccc", getThemeColor(0.5, themeId));
	}
	const span = range.max - range.min;
	const stops = colors.map((color, index) => {
		const position =
			colors.length <= 1
				? range.min
				: range.min + (span * index) / (colors.length - 1);
		return [position, color] as const;
	});

	return nullFallback(
		property,
		"#cccccc",
		linearInterpolate(featureProperty(property), stops),
	);
}

const BREXIT_THEME = themes.find(({ id }) => id === "redblue")!;

/** The solid colours of the referendum bars: the theme's second shades. */
export const BREXIT_LEAVE_COLOR = BREXIT_THEME.colors.at(1)!;
export const BREXIT_REMAIN_COLOR = BREXIT_THEME.colors.at(-2)!;

/** The legend's gradient, Remain at the bottom and Leave at the top. */
export const BREXIT_LEGEND_GRADIENT = `linear-gradient(to bottom, ${BREXIT_THEME.colors.join(", ")})`;

/** Remain is blue and Leave red, with an even vote at the neutral middle. */
export function getColorForBrexitLeave(
	pctLeave: number,
	options: MapOptions["brexit"],
): string {
	const midpoint = 50;
	const { min, max } = options.colorRange;
	const leave =
		pctLeave <= midpoint
			? normalizeValue(pctLeave, min, midpoint) / 2
			: 0.5 + normalizeValue(pctLeave, midpoint, max) / 2;
	return getThemeColor(1 - leave, BREXIT_THEME.id);
}

const NEUTRAL_RGB = [240, 240, 240] as const;
const FEMALE_RGB = [255, 105, 180] as const;
const MALE_RGB = [70, 130, 180] as const;

export function getColorForGenderRatio(
	ratio: number,
	mapOptions: MapOptions["gender"],
) {
	const range = mapOptions.colorRange;
	if (ratio < 0) {
		const t = normalizeValue(ratio, range.min, 0);
		return `rgba(${Math.round(FEMALE_RGB[0] + t * (NEUTRAL_RGB[0] - FEMALE_RGB[0]))}, ${Math.round(FEMALE_RGB[1] + t * (NEUTRAL_RGB[1] - FEMALE_RGB[1]))}, ${Math.round(FEMALE_RGB[2] + t * (NEUTRAL_RGB[2] - FEMALE_RGB[2]))}, 0.8)`;
	} else {
		const t = normalizeValue(ratio, 0, range.max);
		return `rgba(${Math.round(NEUTRAL_RGB[0] + t * (MALE_RGB[0] - NEUTRAL_RGB[0]))}, ${Math.round(NEUTRAL_RGB[1] + t * (MALE_RGB[1] - NEUTRAL_RGB[1]))}, ${Math.round(NEUTRAL_RGB[2] + t * (MALE_RGB[2] - NEUTRAL_RGB[2]))}, 0.8)`;
	}
}

export function getGenderColorExpression(
	range: MapOptions["gender"]["colorRange"],
	property = "value",
): MapExpression {
	const value = featureProperty(property);
	return when(
		[
			[equal(value, null), "#cccccc"],
			[
				lessThan(value, 0),
				linearInterpolate(value, [
					[range.min, "rgba(255, 105, 180, 0.8)"],
					[0, "rgba(240, 240, 240, 0.8)"],
				]),
			],
		],
		linearInterpolate(value, [
			[0, "rgba(240, 240, 240, 0.8)"],
			[range.max, "rgba(70, 130, 180, 0.8)"],
		]),
	);
}

export function getPercentageColorExpression(
	color: string,
	mapOptions: CategoryOptions,
	isDark = false,
): MapExpression {
	const range = mapOptions.percentageRange;
	const partyRgb = hexToRgb(color);
	const neutralColor = isDark ? "#1f2937" : "#f5f5f5";
	const neutralRgb = hexToRgb(neutralColor);
	return nullFallback(
		"percentage",
		neutralColor,
		linearInterpolate(featureProperty("percentage"), [
			[
				range.min,
				`rgb(${neutralRgb.r}, ${neutralRgb.g}, ${neutralRgb.b})`,
			],
			[range.max, `rgb(${partyRgb.r}, ${partyRgb.g}, ${partyRgb.b})`],
		]),
	);
}
