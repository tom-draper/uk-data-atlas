import { DATASET_DECLARATIONS, themeOfTopic } from "@uk-data-atlas/datasets";
import type { DeclaredDatasetId } from "@uk-data-atlas/datasets";
import { definitionOf, type DatasetDeclaration } from "@uk-data-atlas/datasets";
import type {
	DatasetDisplay,
	DisplayFormat,
	DisplayMapView,
	DisplayRanking,
	DisplayMeasure,
	DisplaySeriesMeasure,
} from "@uk-data-atlas/datasets";
import { getFeatureProp } from "@/lib/types";
import { read, valueOf } from "./displayValue.ts";
import { createBoundaryAggregationSpec } from "@/lib/datasets/aggregation/ports";
import { collectBoundaryRecords } from "@/lib/datasets/aggregation/numeric";
import { formatCompactCount, formatCount } from "@/lib/utils/formatCount";
import type { CatalogueDataset } from "@/lib/data/catalog";
import type { MapOptions } from "@/lib/types/mapOptions";
import type { ChartDatasetDefinition, ChartDefinition } from "./types.ts";
import type { BarsCardConfig } from "../measures/barsConfig.ts";
import type { DeprivationCardConfig } from "./deprivationCard.ts";
import type { BreakdownCardConfig } from "../measures/breakdownConfig.ts";
import type { SeriesCardConfig } from "../measures/seriesConfig.ts";
import { CATEGORY_CHART_DEFINITIONS } from "./categories.ts";
import {
	defineValueCard,
	type NationCensusCard,
	type ValueCardConfig,
} from "./valueCard.ts";

/**
 * The website's reading of a dataset declaration: its chart card, map colours,
 * legend and measure choice come from the declaration's `display`, so a
 * dataset that fits needs no website code of its own.
 */

type Displayed = DatasetDeclaration & { display: DatasetDisplay };

const displayed = DATASET_DECLARATIONS.filter(
	(declaration): declaration is Displayed =>
		declaration.display !== undefined,
);

/** The component every declared card is drawn by. */
export const DECLARED_CHART_COMPONENT = "@/components/charts/ValueCard";

/** A declared card's key: its theme, then its id, such as `economy-claimant-count`. */
export const declaredChartKey = (declaration: Displayed) =>
	`${themeOfTopic(declaration.topic)}-${declaration.id}`;

function formatCountValue(
	format: Extract<DisplayFormat, { kind: "count" }>,
	value: number,
) {
	const scaled = format.scale === undefined ? value : value * format.scale;
	if (format.digits !== undefined)
		return scaled.toLocaleString(format.locale, {
			minimumFractionDigits: format.digits,
			maximumFractionDigits: format.digits,
		});
	const whole = format.round ? Math.round(scaled) : scaled;
	return format.locale
		? whole.toLocaleString(format.locale)
		: formatCount(whole);
}

/**
 * A number with its prefix: a negative sum reads "-£2,584,000", its sign
 * before the currency rather than after it.
 */
const prefixed = (
	prefix: string | undefined,
	value: number,
	write: (value: number) => string,
) =>
	prefix && value < 0
		? `-${prefix}${write(-value)}`
		: `${prefix ?? ""}${write(value)}`;

export function formatDisplay(format: DisplayFormat, value: number): string {
	switch (format.kind) {
		case "decimal":
			return `${prefixed(format.prefix, value, (number) => number.toFixed(format.digits))}${format.suffix ?? ""}`;
		case "count":
			return `${prefixed(format.prefix, value, (number) => formatCountValue(format, number))}${format.suffix ?? ""}`;
		case "compact":
			return `${formatCompactCount(value)}${format.suffix ?? ""}`;
		case "rank": {
			const rank = format.of + 1 - value;
			return rank <= 1
				? "Most deprived"
				: rank >= format.of
					? "Least deprived"
					: `Rank ${Math.round(rank).toLocaleString()}`;
		}
		case "millions":
			return `${format.prefix ?? ""}${
				value >= 1_000
					? `${(value / 1_000).toFixed(1)}bn`
					: `${value.toFixed(0)}m`
			}${format.suffix ?? ""}`;
		case "thousands":
			return `${format.prefix ?? ""}${Math.round(value / 1000)}k${format.suffix ?? ""}`;
	}
}

/** A dotted path into a record, whatever its type. */
const flag = (record: unknown, path: string): unknown => {
	let current: unknown = record;
	for (const key of path.split(".")) {
		if (current === null || typeof current !== "object") return undefined;
		current = (current as Record<string, unknown>)[key];
	}
	return current;
};

const declarationFor = (type: string) =>
	displayed.find((declaration) => declaration.id === type);

/** The display of a declared dataset, or undefined for any other. */
export const declaredDisplay = (type: string): DatasetDisplay | undefined =>
	declarationFor(type)?.display;

const measureFor = (display: DatasetDisplay, id: string | undefined) =>
	display.measures.find((measure) => measure.id === id) ??
	display.measures[0];

/** The measure a visitor has chosen, or the default, for a declared dataset. */
export function declaredMeasure(
	type: string,
	options: MapOptions,
): DisplayMeasure | undefined {
	const display = declaredDisplay(type);
	if (!display) return undefined;
	const chosen = (
		options as Record<string, { measure?: string } | undefined>
	)[type]?.measure;
	return measureFor(display, chosen);
}

/**
 * Rounds to two significant figures, down or up, so a range from data reads
 * as plain numbers on the legend.
 */
const roundTo2 = (value: number, direction: "floor" | "ceil") => {
	if (value === 0 || !Number.isFinite(value)) return value;
	const step = 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1);
	return Math[direction](value / step) * step;
};

/**
 * The colour range a declared measure takes from the drawn data, and the
 * data's full extent, or undefined where the measure keeps its fixed range.
 * That is a measure marked `rangeFromData`, and a count summed onto other
 * boundaries (listed in the dataset's `summedFields`), whose fixed range was
 * set for the published areas and would leave larger or smaller ones in one
 * colour. A count is coloured from its 5th to 95th percentile, much as the
 * fixed ranges were chosen.
 */
export function declaredDataRange(
	type: string,
	dataset: {
		data: Record<string, unknown>;
		summedFields?: readonly string[];
	},
	options: MapOptions,
):
	| {
			range: { min: number; max: number };
			extent: { min: number; max: number };
	  }
	| undefined {
	const measure = declaredMeasure(type, options);
	if (!measure) return undefined;
	const summed =
		typeof measure.field === "string" &&
		dataset.summedFields?.includes(measure.field) === true;
	if (!measure.rangeFromData && !summed) return undefined;
	const values: number[] = [];
	for (const record of Object.values(dataset.data)) {
		const value = valueOf(record, measure.field);
		if (value !== null) values.push(value);
	}
	if (values.length === 0) return undefined;
	values.sort((a, b) => a - b);
	const extent = { min: values[0], max: values[values.length - 1] };
	if (!summed) return { range: extent, extent };
	const at = (share: number) =>
		values[Math.round(share * (values.length - 1))];
	const min = roundTo2(at(0.05), "floor");
	const max = roundTo2(at(0.95), "ceil");
	return {
		range: max > min ? { min, max } : extent,
		extent: {
			min: Math.min(extent.min, min),
			max: roundTo2(Math.max(extent.max, max), "ceil"),
		},
	};
}

/** The initial map options of a declared dataset. */
export const declaredDefaultOptions = (type: string) => {
	const display = declaredDisplay(type);
	if (!display) return undefined;
	const [first] = display.measures;
	return { measure: first.id, colorRange: { ...first.colorRange } };
};

/** The years of a deprivation index's earlier editions, if it has any. */
export const declaredEditionYears = (type: string): readonly number[] =>
	declaredDisplay(type)?.deprivation?.earlierEditions?.editions.map(
		({ year }) => year,
	) ?? [];

/** The initial map options of each earlier edition, kept apart from the latest's. */
export const declaredEditionOptions = () =>
	Object.fromEntries(
		displayed.flatMap(({ id }) =>
			declaredEditionYears(id).map((year) => [
				`${id}-${year}`,
				declaredDefaultOptions(id),
			]),
		),
	);

/**
 * The measures each options entry can choose between, the first being its
 * default. An earlier edition offers the same ones as the latest.
 */
export const declaredOptionMeasures = (): Readonly<
	Record<string, readonly DisplayMeasure[]>
> =>
	Object.fromEntries(
		displayed.flatMap(({ id, display }) =>
			[
				id,
				...declaredEditionYears(id).map((year) => `${id}-${year}`),
			].map((key) => [key, display.measures]),
		),
	);

/** The views a dataset's map can show, the first being its default, if it declares any. */
export const declaredMapViews = (
	type: string,
): readonly DisplayMapView[] | undefined =>
	DATASET_DECLARATIONS.find((declaration) => declaration.id === type)
		?.mapViews;

/** The map view a link names, or the dataset's first when it names none or an unknown one. */
export const declaredMapView = (
	type: string,
	view: string | undefined,
): DisplayMapView | undefined => {
	const views = declaredMapViews(type);
	return views?.find(({ id }) => id === view) ?? views?.[0];
};

/** How a map's areas read in a ranking, if its dataset declares it. */
export const declaredRanking = (
	dataset: string,
	view: string | undefined,
): DisplayRanking | undefined => {
	const declaration = DATASET_DECLARATIONS.find(({ id }) => id === dataset);
	return (
		declaration?.mapViews?.find(({ id }) => id === view)?.ranking ??
		declaration?.ranking
	);
};

/** The initial colour range of every declared map view, by its options group. */
export const declaredMapViewOptions = () =>
	Object.fromEntries(
		DATASET_DECLARATIONS.flatMap(({ mapViews }) => mapViews ?? []).map(
			(view) => [view.optionsKey, { colorRange: { ...view.colorRange } }],
		),
	);

/** The record describing an area, reached through `recordsVia` when the dataset names one. */
const recordKey = (
	dataset: Record<string, unknown>,
	via: string | undefined,
	code: string,
): string | undefined =>
	via === undefined
		? code
		: (dataset[via] as Record<string, string> | undefined)?.[code];

/**
 * The earlier releases of the card's own geography that the statistics are
 * also stored on. Each holds the codes later releases dropped, so an area's
 * periods from before its code changed are read from there. Only for the
 * dataset's own statistics, newest first.
 */
const earlierReleases = (
	declaration: Displayed,
	datasetId: string,
	geography: string,
	boundaryYear: number,
): number[] => {
	if (datasetId !== declaration.id) return [];
	const alsoIn = (declaration.statistics as { alsoIn?: unknown } | undefined)
		?.alsoIn;
	if (!Array.isArray(alsoIn)) return [];
	return (alsoIn as Array<{ geography: string; year: number }>)
		.filter(
			(release) =>
				release.geography === geography && release.year < boundaryYear,
		)
		.map((release) => release.year)
		.sort((a, b) => b - a);
};

const seriesFor = (
	declaration: Displayed,
	series: NonNullable<DatasetDisplay["series"]>,
	measureId: string,
): SeriesCardConfig => {
	const read = (declared: DisplaySeriesMeasure) =>
		typeof declared === "string"
			? { measure: declared }
			: { measure: declared.measure, dimensions: declared.dimensions };
	const { measure, dimensions } = read(
		series.measures[measureId] ?? Object.values(series.measures)[0]!,
	);
	const count = series.countOf?.[measure];
	const counted = count === undefined ? undefined : read(count);
	const weight = series.weightOf?.[measure];
	const datasetId = series.release?.datasetId ?? declaration.id;
	const geography = series.release?.geography ?? declaration.boundary.type;
	const boundaryYear =
		series.release?.boundaryYear ?? declaration.boundary.year;
	// Map statistics can have aliases on releases the measure does not publish.
	const earlier =
		series.release?.boundaryYear === undefined
			? earlierReleases(declaration, datasetId, geography, boundaryYear)
			: [];
	return {
		request: {
			measure,
			datasetId,
			geography,
			boundaryYear,
			...(dimensions ? { dimensions } : {}),
		},
		...(counted ? { countMeasure: counted.measure } : {}),
		...(counted?.dimensions ? { countDimensions: counted.dimensions } : {}),
		...(weight ? { weightMeasure: weight } : {}),
		...(earlier.length ? { earlier } : {}),
		...(series.breaks ? { breaks: series.breaks } : {}),
		...(series.combine ? { combine: series.combine } : {}),
		heading: series.headings?.[measureId] ?? series.heading,
		period: series.period,
		source: series.source,
		accent: series.accent,
		line: series.line ?? series.accent,
	};
};

const breakdownFor = (
	declaration: Displayed,
	breakdown: NonNullable<DatasetDisplay["breakdown"]>,
): BreakdownCardConfig => ({
	request: {
		measure: breakdown.measure,
		datasetId: declaration.id,
		geography: declaration.boundary.type,
		boundaryYear: declaration.boundary.year,
	},
	dimension: breakdown.dimension,
	total: breakdown.total,
	parts: breakdown.parts,
	accent: breakdown.accent,
	order: breakdown.order,
	heading: breakdown.heading,
	period: breakdown.period,
	source: breakdown.source,
	coverage: breakdown.coverage,
});

const deprivationFor = (
	declaration: Displayed,
	deprivation: NonNullable<DatasetDisplay["deprivation"]>,
): DeprivationCardConfig => ({
	...deprivation,
	datasetType: declaration.id as DeprivationCardConfig["datasetType"],
	headlineMeasure: declaration.display.measures[0].id,
});

/**
 * A card for each earlier edition of a deprivation index, after the latest.
 * Each is always shown, so hovering an area never adds or removes a card and
 * shifts the cards below.
 */
const editionCharts = (
	latest: ChartDefinition,
	deprivation: DeprivationCardConfig,
): ChartDefinition[] =>
	[...(deprivation.earlierEditions?.editions ?? [])]
		.sort((a, b) => b.year - a.year)
		.map((edition) => ({
			topic: latest.topic,
			key: `${latest.key}-${edition.year}`,
			label: `Deprivation (${deprivation.label}) [${edition.year}]`,
			componentPath: latest.componentPath,
			deprivation: {
				...deprivation,
				edition: { ...edition, latestYear: latest.year },
			},
			// The same statistics, so the two cards share one cached result.
			calculateStats: latest.calculateStats,
			year: edition.year,
		}));

const barsFor = (
	declaration: Displayed,
	bars: NonNullable<DatasetDisplay["bars"]>,
): BarsCardConfig => {
	const request = {
		datasetId: bars.release?.datasetId ?? declaration.id,
		geography: bars.release?.geography ?? declaration.boundary.type,
		boundaryYear: bars.release?.boundaryYear ?? declaration.boundary.year,
	};
	return {
		request,
		...(bars.releases && {
			requests: Object.fromEntries(
				Object.entries(bars.releases).map(([id, release]) => [
					id,
					{ ...request, ...release },
				]),
			),
		}),
		measures: bars.measures,
		...(bars.views ? { views: bars.views } : {}),
		dimension: bars.dimension,
		bars: bars.bars,
		combine: bars.combine,
		ramp: bars.ramp,
		digits: bars.digits,
		heading: bars.heading,
	};
};

/** The initial of each nation's area codes. */
const NATION_INITIALS: Readonly<Record<string, string>> = {
	"GB-ENG": "E",
	"GB-WLS": "W",
	"GB-SCT": "S",
	"GB-NIR": "N",
};

/**
 * How a card reads the nations its dataset leaves out: where the dataset's
 * records hold one census measure's members under `metrics`, the same members
 * can be read from another nation's own census. Only the members the dataset
 * declares are asked for, so a nation that splits a category differently has
 * it not published in this form rather than summed to fit.
 */
const nationCensusOf = (
	declaration: Displayed,
	config: ValueCardConfig,
): NationCensusCard | undefined => {
	const covers = (declaration.coverageCountries ?? []).map(
		(country) => NATION_INITIALS[country],
	);
	if (!covers.length || covers.length === 4 || covers.some((c) => !c))
		return undefined;
	const { fields, dimensions, computed } = declaration.statistics;
	if (!Array.isArray(fields) || fields.length !== 1) return undefined;
	const [field] = fields;
	const slug = /^metrics\.\{([^}.]+)\}$/.exec(field!.path)?.[1];
	const dimension = dimensions?.find((declared) => declared.slug === slug);
	if (!dimension?.members?.length || field!.members) return undefined;
	const rules = Object.entries(computed ?? {}).filter(([path]) =>
		/^metrics\.[^.*{]+$/.test(path),
	);
	const context = { code: "", header: {}, dataset: () => ({}) };
	return {
		covers: covers as string[],
		measure: field!.measure,
		dimension: dimension.slug,
		members: dimension.members!.map(({ key, code }) => ({
			key,
			code: code ?? key,
		})),
		fromMetrics: (summed) => {
			const metrics: Record<string, number> = { ...summed };
			const record = { metrics };
			for (const [path, rule] of rules) {
				const value = rule(record, path.split("."), context as never);
				if (typeof value === "number" && Number.isFinite(value))
					metrics[path.slice("metrics.".length)] = value;
			}
			return config.fromRecord({ data: { record } }, "record");
		},
	};
};

const cardFor = (
	declaration: Displayed,
	measure: DisplayMeasure,
): ValueCardConfig | undefined => {
	const { card, recordsVia } = declaration.display;
	if (!card) return undefined;
	if (!measure.card)
		throw new Error(
			`${declaration.id} draws a card but measure ${measure.id} declares none`,
		);
	const secondary = measure.card.secondary ?? card.secondary;
	const config = defineValueCard<
		{ data: Record<string, Record<string, unknown>> },
		Record<string, unknown>
	>({
		heading: measure.card.heading ?? card.heading,
		...((measure.card.period ?? card.period)
			? { period: (measure.card.period ?? card.period)! }
			: {}),
		source: card.source,
		...(card.coverage ? { coverage: card.coverage } : {}),
		...card.appearance,
		unit: measure.card.unit,
		...(measure.card.prefix ? { prefix: measure.card.prefix } : {}),
		...(card.hoverRecord ? { hoverRecord: true } : {}),
		...(card.summariseLsoas
			? {
					combineLsoas: declaration.display.aggregation.aggregate as (
						records: Record<string, unknown>[],
					) => Record<string, unknown> | null,
				}
			: {}),
		...(measure.card.digits === undefined
			? {}
			: { digits: measure.card.digits }),
		...(measure.card.format
			? {
					format: (value: number) =>
						formatDisplay(measure.card!.format!, value),
				}
			: {}),
		maximum: measure.card.maximum,
		...(card.pills
			? {
					pills: (record: Record<string, unknown>) =>
						card.pills!.map((pill) => ({
							label: pill.label,
							value: read(record, pill.field),
							unit: pill.unit,
							digits: pill.digits,
						})),
				}
			: {}),
		...(recordsVia
			? {
					lookup: (
						dataset: Record<string, unknown>,
						code: string,
					) => {
						const key = recordKey(dataset, recordsVia, code);
						return key === undefined
							? undefined
							: (
									dataset.data as Record<
										string,
										Record<string, unknown>
									>
								)[key];
					},
				}
			: {}),
		value: (record) => {
			const value = valueOf(record, measure.card?.field ?? measure.field);
			return measure.card?.zeroIsMissing && value === 0 ? null : value;
		},
		...(secondary
			? {
					secondary: (record) => {
						const value = read(record, secondary.field);
						if (value === null) return undefined;
						if (secondary.versus === undefined)
							return formatDisplay(secondary.format, value);
						const other = read(record, secondary.versus);
						return other === null
							? undefined
							: `${formatDisplay(secondary.format, value)} vs ${formatDisplay(secondary.format, other)}`;
					},
				}
			: (measure.card.note ?? card.secondaryText)
				? {
						secondary: (record) =>
							card.secondaryHiddenWhen &&
							flag(record, card.secondaryHiddenWhen) === true
								? undefined
								: (measure.card!.note ?? card.secondaryText),
					}
				: {}),
	});
	const nations = recordsVia
		? undefined
		: nationCensusOf(declaration, config);
	return nations ? { ...config, nations } : config;
};

const chartDefinitionOf = (declaration: Displayed): ChartDatasetDefinition => {
	const { display } = declaration;
	const [first] = display.measures;
	const { recordsVia } = display;
	const aggregate = display.aggregation.aggregate as (
		records: unknown[],
	) => unknown;
	const aggregation = createBoundaryAggregationSpec(
		declaration.id,
		display.aggregation.scope,
		recordsVia
			? // Over the whole dataset: each record counts once however many
				// areas map to it.
				(features, codeProp, dataset: Record<string, unknown>) => {
					const data = dataset.data as Record<string, unknown>;
					const keys = new Set<string>();
					for (const feature of features) {
						const key = recordKey(
							dataset,
							recordsVia,
							getFeatureProp(feature.properties, codeProp) ?? "",
						);
						if (key !== undefined && key in data) keys.add(key);
					}
					return aggregate([...keys].map((key) => data[key]));
				}
			: (features, codeProp, data: Record<string, unknown>) =>
					aggregate(
						collectBoundaryRecords(
							features,
							data,
							codeProp,
							display.aggregation.distinct,
						),
					),
	);
	const optionsOf = (options: MapOptions) =>
		measureFor(
			display,
			(options as Record<string, { measure?: string } | undefined>)[
				declaration.id
			]?.measure,
		);
	// One card per measure, so a card's functions keep their identity across
	// renders and the value card's per-authority cache can hit.
	const cards = new Map<DisplayMeasure, ValueCardConfig | undefined>();
	const cardOf = (measure: DisplayMeasure) => {
		if (!cards.has(measure))
			cards.set(measure, cardFor(declaration, measure));
		return cards.get(measure);
	};
	const chart: ChartDefinition = {
		topic: declaration.topic,
		key: declaredChartKey(declaration),
		label: display.label,
		componentPath: display.component ?? DECLARED_CHART_COMPONENT,
		...(display.card
			? {
					card: cardOf(
						measureFor(display, display.card.fixedMeasure),
					),
					cardForOptions: (options: MapOptions) =>
						cardOf(
							display.card?.fixedMeasure
								? measureFor(display, display.card.fixedMeasure)
								: optionsOf(options),
						)!,
				}
			: {}),
		...(display.series
			? {
					seriesForOptions: (options: MapOptions) =>
						seriesFor(
							declaration,
							display.series!,
							optionsOf(options).id,
						),
				}
			: {}),
		...(display.breakdown
			? { breakdown: breakdownFor(declaration, display.breakdown) }
			: {}),
		...(display.deprivation
			? {
					deprivation: deprivationFor(
						declaration,
						display.deprivation,
					),
				}
			: {}),
		// The editions are told apart by id, the first being the one shown.
		...(display.bars
			? {
					bars: barsFor(declaration, display.bars),
					datasetId: Object.keys(display.bars.measures)[0],
					keyBy: "id" as const,
				}
			: {}),
		calculateStats: (
			aggregator,
			geojson,
			data,
			location,
			datasetId,
			dataset,
		) => {
			const records = recordsVia ? dataset : data;
			return records
				? aggregator.aggregate(
						aggregation,
						geojson,
						records as Record<string, unknown>,
						location,
						datasetId,
					)
				: null;
		},
		year: display.year,
	};
	return {
		...definitionOf(declaration),
		chart,
		...(display.deprivation?.earlierEditions
			? {
					charts: [
						chart,
						...editionCharts(
							chart,
							deprivationFor(declaration, display.deprivation),
						),
					],
				}
			: {}),
		map: {
			valueFor: (dataset, code, options) => {
				const key = recordKey(
					dataset as unknown as Record<string, unknown>,
					recordsVia,
					code,
				);
				return key === undefined
					? null
					: valueOf(
							(dataset.data as Record<string, unknown>)[key],
							optionsOf(options).field,
						);
			},
			sourceMode: (_dataset, options) =>
				`${declaration.id}:${optionsOf(options).id}`,
			getColorRange: (dataset, options) =>
				declaredDataRange(
					declaration.id,
					dataset as unknown as Parameters<
						typeof declaredDataRange
					>[1],
					options,
				)?.range ?? optionsOf(options).colorRange,
			initialColorRange: (options) => optionsOf(options).colorRange,
			colorRange: first.colorRange,
			...(first.invertColor === false ? { invertColor: false } : {}),
			legend: {
				bounds: (options) => {
					const { legend } = optionsOf(options);
					return { min: legend.min, max: legend.max };
				},
				min: first.legend.min,
				max: first.legend.max,
				format: (value, options) =>
					formatDisplay(optionsOf(options).legend.format, value),
			},
		},
	};
};

/** The chart definition of every declared dataset that has a display or categories. */
export const DECLARED_CHART_DEFINITIONS: readonly ChartDatasetDefinition<CatalogueDataset>[] =
	[
		...displayed.map(
			(declaration) =>
				chartDefinitionOf(
					declaration,
				) as unknown as ChartDatasetDefinition<CatalogueDataset>,
		),
		...CATEGORY_CHART_DEFINITIONS,
	];

export type { DeclaredDatasetId };
