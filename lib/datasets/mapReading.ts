import {
	DATASET_DECLARATIONS,
	PARTIES,
	type BrexitConstituencyDataset,
	type BrexitLADDataset,
	type DisplayFormat,
	type GeneralElectionDataset,
	type LocalElectionDataset,
	type PopulationAgeSexRecord,
} from "@uk-data-atlas/datasets";
import { getChartDatasetDefinition } from "@/lib/datasets";
import type { CategoryRecords } from "@/lib/map/manager/featureBuilder";
import { computedPopulationValue } from "@/lib/map/rendering/population";
import type { Dataset } from "@/lib/types";
import type { CategoryOptions, MapOptions } from "@/lib/types/mapOptions";
import { isCategoryDataset } from "./categories";
import {
	declaredDisplay,
	declaredMapView,
	declaredMeasure,
	formatDisplay,
} from "./declared";

/**
 * What the map shows, in words: its title, and the figure behind an area's
 * colour. The tooltip and the legend both read it here, so they always agree
 * with the map and with each other.
 */

export type MapTitle = {
	name: string;
	/** The year or period mapped, such as "2025" or "2022-2024". */
	period: string;
};

export type MapReading = {
	/** The figure on the legend's scale; null where it has no scale or no data. */
	value: number | null;
	/** The figure as text, such as "£340,000"; null where the area has none. */
	text: string | null;
	/** What the figure is, such as "Median". */
	label: string;
};

/** The dataset on the map, as the legend and tooltip name it. */
export function mapTitle(dataset: Dataset, view: string | undefined): MapTitle {
	if (dataset.type === "custom" || dataset.type === "network")
		return { name: dataset.name, period: String(dataset.year) };
	const display = declaredDisplay(dataset.type);
	// A label such as "Life Expectancy [2022-2024]" writes its period in full.
	const written = /\[(.+)\]$/.exec(display?.label ?? "")?.[1];
	return {
		name:
			declaredMapView(dataset.type, view)?.name ??
			DATASET_DECLARATIONS.find(({ id }) => id === dataset.type)
				?.mapName ??
			getChartDatasetDefinition(dataset.type)?.source.name ??
			dataset.type,
		period:
			written && display?.year === dataset.year
				? written
				: String(dataset.year),
	};
}

/**
 * A legend's format with the detail one area deserves: "£340,000" where the
 * scale says "£340k", and a decimal place on a percentage.
 */
function precise(format: DisplayFormat): DisplayFormat {
	if (format.kind === "thousands")
		return {
			kind: "count",
			locale: "en-GB",
			round: true,
			prefix: format.prefix,
			suffix: format.suffix,
		};
	if (format.kind === "decimal" && format.digits === 0)
		return format.prefix
			? { ...format, kind: "count", digits: undefined, round: true }
			: { ...format, digits: 1 };
	return format;
}

const percent = (value: number) => `${value.toFixed(1)}%`;

const NOTHING: MapReading = { value: null, text: null, label: "" };

const partyName = (code: string) =>
	(PARTIES as Record<string, { name: string }>)[code]?.name ?? code;

/** The largest group once the ones hidden in the legend are left out. */
function largest(
	groups: readonly (readonly [string, number])[],
	excluded: readonly string[] = [],
) {
	let best: readonly [string, number] | undefined;
	for (const group of groups)
		if (!excluded.includes(group[0]) && group[1] > (best?.[1] ?? 0))
			best = group;
	return best;
}

/** An area mapped by its largest group, or by one group's share. */
function groupReading(
	groups: readonly (readonly [string, number])[],
	options: CategoryOptions,
	nameOf: (group: string) => string,
	of: string,
): MapReading {
	const total = groups.reduce((sum, [, count]) => sum + count, 0);
	if (total <= 0) return NOTHING;
	if (options.mode === "percentage" && options.selected) {
		const { selected } = options;
		const count = groups.find(([name]) => name === selected)?.[1] ?? 0;
		const share = (count / total) * 100;
		return {
			value: share,
			text: percent(share),
			label: `${nameOf(selected)}, share of ${of}`,
		};
	}
	const winner = largest(groups, options.excluded);
	return winner
		? {
				value: null,
				text: nameOf(winner[0]),
				label: `${percent((winner[1] / total) * 100)} of ${of}`,
			}
		: NOTHING;
}

/**
 * The figure an area is coloured by, or null where the map does not colour
 * areas, such as one of roads. An area without data has null text.
 */
export function mapReading(
	dataset: Dataset,
	code: string,
	options: MapOptions,
	view: string | undefined,
	/** The area's size, read only by a map of figures per square kilometre. */
	areaSqKm: (code: string) => number | undefined = () => undefined,
): MapReading | null {
	const { type } = dataset;
	switch (type) {
		case "network":
			return null;
		case "custom": {
			if (dataset.kind !== "choropleth") return null;
			const value = dataset.data[code];
			return typeof value === "number"
				? {
						value,
						text: value.toLocaleString("en-GB", {
							maximumFractionDigits: 2,
						}),
						label: dataset.dataColumn,
					}
				: { ...NOTHING, label: dataset.dataColumn };
		}
		case "brexit":
		case "brexit-constituency": {
			const leave = (
				dataset as BrexitLADDataset | BrexitConstituencyDataset
			).data[code]?.pctLeave;
			if (leave === undefined) return NOTHING;
			return {
				value: leave,
				text:
					leave >= 50
						? `${percent(leave)} Leave`
						: `${percent(100 - leave)} Remain`,
				label: type === "brexit" ? "of votes" : "of votes, an estimate",
			};
		}
		case "general-election":
		case "local-election": {
			const record = (
				dataset as LocalElectionDataset | GeneralElectionDataset
			).data[code];
			const election = options[type];
			if (election.metric === "turnout") {
				const turnout = record?.turnoutPercent;
				return turnout
					? {
							value: turnout,
							text: percent(turnout),
							label: "Turnout",
						}
					: { ...NOTHING, label: "Turnout" };
			}
			return groupReading(
				Object.entries(record?.partyVotes ?? {}).map(
					([party, votes]) => [party, Number(votes ?? 0)] as const,
				),
				election,
				partyName,
				"votes",
			);
		}
	}

	if (isCategoryDataset(type)) {
		const records = dataset as unknown as CategoryRecords;
		return groupReading(
			Object.values(records.data[code] ?? {}).flatMap((groups) =>
				Object.entries(groups).map(
					([name, { population }]) => [name, population] as const,
				),
			),
			options[type],
			(name) => name,
			"residents",
		);
	}

	const mapView = declaredMapView(type, view);
	if (mapView) {
		const record = (
			dataset.data as unknown as Record<string, PopulationAgeSexRecord>
		)[code];
		const { computed, perSquareKm } = mapView.value;
		// The view's own title already says what the figure is.
		if (!record) return NOTHING;
		let value = computedPopulationValue(computed, record);
		if (perSquareKm) {
			const area = areaSqKm(code);
			if (!area) return NOTHING;
			value /= area;
		}
		if (computed === "genderBalance")
			return {
				value,
				text: `${percent(Math.abs(value) * 100)} more ${value < 0 ? "females" : "males"}`,
				label: "",
			};
		return {
			value,
			text: formatDisplay(
				mapView.ranking?.format ?? { kind: "count" },
				value,
			),
			label: "",
		};
	}

	const map = getChartDatasetDefinition(type)?.map;
	if (!map?.valueFor) return null;
	const measure = declaredMeasure(type, options);
	const measures = declaredDisplay(type)?.measures.length ?? 0;
	const label = measure && measures > 1 ? measure.label : "";
	const value = map.valueFor(dataset as never, code, options);
	if (value === null || !Number.isFinite(value)) return { ...NOTHING, label };
	return {
		value,
		text: measure
			? formatDisplay(precise(measure.legend.format), value)
			: map.legend.format(value, options),
		label,
	};
}
