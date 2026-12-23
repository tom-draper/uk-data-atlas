import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { BASE_MAP_STYLES } from "@/lib/config/baseMapStyles";
import { CATEGORY_DATASET_TYPES } from "@/lib/datasets/categories";
import { declaredOptionMeasures } from "@/lib/datasets/declared";
import { themes } from "@/lib/map/colorScale/themes";
import type {
	CategoryOptions,
	ColorRangeOption,
	DeclaredMapOptions,
	MapOptions,
} from "@/lib/types/mapOptions";

const COLOR_RANGE_KEYS = Object.keys(DEFAULT_MAP_OPTIONS).filter(
	(key): key is keyof MapOptions =>
		"colorRange" in DEFAULT_MAP_OPTIONS[key as keyof MapOptions],
);
/** The options that hold a choice of measure, with the measures on offer. */
const MEASURES = Object.entries(declaredOptionMeasures()).filter(
	(entry): entry is [keyof MapOptions, (typeof entry)[1]] =>
		entry[1].length > 1 && entry[0] in DEFAULT_MAP_OPTIONS,
);
const CATEGORY_KEYS = [
	"general-election",
	"local-election",
	...CATEGORY_DATASET_TYPES,
] as const;
/**
 * Shared links name these options as they were before the datasets took
 * kebab-case ids, so the links keep working.
 */
const PARAM_NAMES: Readonly<Record<string, string>> = {
	"general-election": "generalElection",
	"local-election": "localElection",
	"brexit-constituency": "brexitConstituency",
	"fuel-poverty": "fuelPoverty",
	"house-price": "housePrice",
	"life-expectancy": "lifeExpectancy",
};
const paramName = (key: string) => PARAM_NAMES[key] ?? key;
const MAP_OPTION_PARAMS = [
	"theme",
	"base",
	"data",
	"borders",
	"boundaries",
	"overlay",
	"opacity",
	...COLOR_RANGE_KEYS.flatMap((key) => [`range.${paramName(key)}`]),
	...CATEGORY_KEYS.flatMap((key) => [
		`selected.${paramName(key)}`,
		`excluded.${paramName(key)}`,
		`percentage.${paramName(key)}`,
	]),
	...MEASURES.map(([key]) => `measure.${paramName(key)}`),
	"selected.network",
	"excluded.network",
	"selected.custom",
	"excluded.custom",
];

const cloneDefaultMapOptions = (): MapOptions =>
	structuredClone(DEFAULT_MAP_OPTIONS);

function parseRange(value: string | null) {
	if (!value) return null;
	const [min, max, ...rest] = value.split(",").map(Number);
	return rest.length === 0 &&
		Number.isFinite(min) &&
		Number.isFinite(max) &&
		min <= max
		? { min, max }
		: null;
}

function writeRange(
	params: URLSearchParams,
	key: string,
	value: { min: number; max: number },
	defaultValue: { min: number; max: number },
) {
	if (value.min !== defaultValue.min || value.max !== defaultValue.max)
		params.set(`range.${key}`, `${value.min},${value.max}`);
}

/** Restores only recognised, non-default display state from an Atlas URL. */
export function mapOptionsFromSearchParams(
	params: URLSearchParams,
): MapOptions {
	const options = cloneDefaultMapOptions();
	const theme = params.get("theme");
	if (themes.some((candidate) => candidate.id === theme))
		options.theme.id = theme as MapOptions["theme"]["id"];
	const base = params.get("base");
	if (BASE_MAP_STYLES.some((candidate) => candidate.id === base))
		options.baseStyle.id = base as MapOptions["baseStyle"]["id"];

	for (const [param, key] of [
		["data", "hideDataLayer"],
		["borders", "hideBorders"],
		["boundaries", "hideBoundaryLayer"],
		["overlay", "hideOverlay"],
	] as const) {
		if (params.get(param) === "1") options.visibility[key] = true;
	}
	const opacityParam = params.get("opacity");
	const opacity = opacityParam === null ? Number.NaN : Number(opacityParam);
	if (Number.isFinite(opacity) && opacity >= 0 && opacity <= 1)
		options.visibility.overlayOpacity = opacity;

	// A measure brings its own colour range, which the link's range replaces.
	for (const [key, measures] of MEASURES) {
		const id = params.get(`measure.${paramName(key)}`);
		const measure = measures.find((candidate) => candidate.id === id);
		if (!measure) continue;
		const option = options[key] as DeclaredMapOptions;
		option.measure = measure.id;
		option.colorRange = { ...measure.colorRange };
	}
	for (const key of COLOR_RANGE_KEYS) {
		const range = parseRange(params.get(`range.${paramName(key)}`));
		if (range) (options[key] as ColorRangeOption).colorRange = range;
	}

	for (const key of CATEGORY_KEYS) {
		const name = paramName(key);
		const selected = params.get(`selected.${name}`);
		const excluded = params
			.get(`excluded.${name}`)
			?.split(",")
			.filter(Boolean);
		const percentageRange = parseRange(params.get(`percentage.${name}`));
		if (selected) {
			options[key].mode = "percentage";
			options[key].selected = selected;
		}
		if (excluded?.length) options[key].excluded = [...new Set(excluded)];
		if (percentageRange) options[key].percentageRange = percentageRange;
	}
	for (const key of ["network", "custom"] as const) {
		const selected = params.get(`selected.${key}`);
		const excluded = params
			.get(`excluded.${key}`)
			?.split(",")
			.filter(Boolean);
		if (key === "network") {
			if (selected) options.network.selected = selected;
			if (excluded?.length)
				options.network.excluded = [...new Set(excluded)];
		} else {
			const selectedValue =
				selected === null ? Number.NaN : Number(selected);
			if (Number.isFinite(selectedValue))
				options.custom.selectedPointValue = selectedValue;
			const excludedValues = excluded
				?.map(Number)
				.filter(Number.isFinite);
			if (excludedValues?.length)
				options.custom.excludedPointValues = [
					...new Set(excludedValues),
				];
		}
	}
	return options;
}

/** Writes a compact canonical representation, removing every default option. */
export function writeMapOptions(params: URLSearchParams, options: MapOptions) {
	for (const key of MAP_OPTION_PARAMS) params.delete(key);
	if (options.theme.id !== DEFAULT_MAP_OPTIONS.theme.id)
		params.set("theme", options.theme.id);
	if (options.baseStyle.id !== DEFAULT_MAP_OPTIONS.baseStyle.id)
		params.set("base", options.baseStyle.id);
	for (const [param, key] of [
		["data", "hideDataLayer"],
		["borders", "hideBorders"],
		["boundaries", "hideBoundaryLayer"],
		["overlay", "hideOverlay"],
	] as const) {
		if (options.visibility[key]) params.set(param, "1");
	}
	if (
		options.visibility.overlayOpacity !==
		DEFAULT_MAP_OPTIONS.visibility.overlayOpacity
	)
		params.set("opacity", String(options.visibility.overlayOpacity));
	const chosenMeasures = new Map(
		MEASURES.flatMap(([key, measures]) => {
			const { measure: id } = options[key] as DeclaredMapOptions;
			const measure = measures.find((candidate) => candidate.id === id);
			return measure && measure !== measures[0] ? [[key, measure]] : [];
		}),
	);
	for (const key of COLOR_RANGE_KEYS) {
		writeRange(
			params,
			paramName(key),
			(options[key] as ColorRangeOption).colorRange,
			chosenMeasures.get(key)?.colorRange ??
				(DEFAULT_MAP_OPTIONS[key] as ColorRangeOption).colorRange,
		);
	}
	for (const [key, measure] of chosenMeasures)
		params.set(`measure.${paramName(key)}`, measure.id);
	for (const key of CATEGORY_KEYS) {
		const option = options[key] as CategoryOptions;
		const defaultOption = DEFAULT_MAP_OPTIONS[key] as CategoryOptions;
		const name = paramName(key);
		if (option.mode === "percentage" && option.selected)
			params.set(`selected.${name}`, option.selected);
		if (option.excluded?.length)
			params.set(
				`excluded.${name}`,
				[...option.excluded].sort().join(","),
			);
		if (
			option.percentageRange.min !== defaultOption.percentageRange.min ||
			option.percentageRange.max !== defaultOption.percentageRange.max
		)
			params.set(
				`percentage.${name}`,
				`${option.percentageRange.min},${option.percentageRange.max}`,
			);
	}
	if (options.network.selected)
		params.set("selected.network", options.network.selected);
	if (options.network.excluded?.length)
		params.set(
			"excluded.network",
			[...options.network.excluded].sort().join(","),
		);
	if (options.custom.selectedPointValue !== undefined)
		params.set(
			"selected.custom",
			String(options.custom.selectedPointValue),
		);
	if (options.custom.excludedPointValues?.length)
		params.set(
			"excluded.custom",
			[...options.custom.excludedPointValues]
				.sort((a, b) => a - b)
				.join(","),
		);
}
