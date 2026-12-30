"use client";

import type { ChartComponentProps } from "@/components/charts/chartComponentTypes";
import { ChartCard } from "@/components/charts/ChartCard";
import { ChartCardValueBar } from "@/components/charts/ChartCardValueBar";
import {
	DeprivationChart,
	type DeprivationView,
} from "@/components/datasets/society/deprivation/DeprivationChart";
import { resolveDeprivation } from "@/components/datasets/society/deprivation/deprivationStats";
import { useCurrentMapOptions } from "@/lib/context/MapOptionsContext";
import { declaredMeasure } from "@/lib/datasets/declared";
import { mapOptionsFor } from "@/lib/map/editionOptions";
import type { DeprivationCardConfig } from "@/lib/datasets/deprivationCard";
import {
	EDITIONS_NOTE,
	earlierEditionRows,
	type EarlierEditionRow,
} from "@/lib/datasets/deprivationEditions";
import type { ActiveViz } from "@/lib/types";
import type {
	DeprivationSummary,
	ScoredDeprivationSummary,
} from "@uk-data-atlas/datasets";

type Record = { [field: string]: unknown };

/** An authority's summary, which an index with domains gives a score for each. */
type Summary = (DeprivationSummary | ScoredDeprivationSummary) & {
	domainScores?: { [domain: string]: number | null | undefined };
};

type DeprivationDataset = {
	id: string;
	type: ActiveViz["datasetType"];
	year: number;
	boundaryType: string;
	boundaryYear: number;
	data: { [code: string]: Record };
	[summaryField: string]: unknown;
};

const numberAt = (record: Record, field: string | undefined) => {
	const value = field === undefined ? undefined : record[field];
	return typeof value === "number" ? value : null;
};

/**
 * The card of any chart definition that sets `deprivation`: one small area
 * shows its own rank or score and decile, a larger area its summary. An index
 * with domains shows a domain's score instead when one is the chosen measure.
 */
export default function MeasureDeprivationChart({
	deprivation,
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	comparedArea = null,
	year,
	codeMapper,
	setActiveViz,
}: ChartComponentProps) {
	const options = useCurrentMapOptions();
	const dataset = (
		availableDatasets as unknown as
			{ [year: string]: DeprivationDataset } | undefined
	)?.[year];
	if (!deprivation || !dataset) return null;
	const measure = declaredMeasure(
		deprivation.datasetType,
		mapOptionsFor(options, deprivation.datasetType, dataset.year),
	);
	const domain =
		deprivation.domains && measure?.id !== deprivation.headlineMeasure
			? measure
			: undefined;
	if (deprivation.edition)
		return (
			<EarlierEditionCard
				deprivation={deprivation}
				edition={deprivation.edition}
				domain={domain}
				dataset={dataset}
				aggregated={(aggregatedData?.[dataset.year] as Summary) ?? null}
				availableDatasets={availableDatasets}
				selectedArea={selectedArea}
				comparedArea={comparedArea}
				codeMapper={codeMapper}
				activeDataset={activeDataset}
				setActiveViz={setActiveViz}
			/>
		);

	const resolve = (area: typeof selectedArea) =>
		resolveDeprivation<Record, Summary>({
			aggregated: (aggregatedData?.[dataset.year] as Summary) ?? null,
			ladStats:
				(dataset[deprivation.summaryField] as {
					[code: string]: Summary;
				}) ?? {},
			selectedArea: area,
			fineArea: { type: deprivation.areaType, records: dataset.data },
			codeMapper,
		});
	const resolved = resolve(selectedArea);

	if (deprivation.domains && domain)
		return (
			<DomainScoreCard
				deprivation={deprivation}
				attribution={deprivation.domains.attribution}
				measure={domain}
				dataset={dataset}
				resolved={resolved}
				activeDataset={activeDataset}
				setActiveViz={setActiveViz}
			/>
		);

	const viewOf = (of: typeof resolved): DeprivationView | null => {
		if (!of || of.kind === "summary") return of;
		const detail = numberAt(of.record, deprivation.metricField);
		return {
			kind: "area",
			decile: numberAt(of.record, deprivation.decileField),
			detail:
				detail === null
					? null
					: { kind: deprivation.metric, value: detail },
		};
	};

	return (
		<DeprivationChart
			index={deprivation}
			dataset={dataset}
			activeDataset={activeDataset}
			view={viewOf(resolved)}
			compared={comparedArea && viewOf(resolve(comparedArea))}
			setActiveViz={setActiveViz}
		/>
	);
}

/**
 * An earlier edition's own card: the selected area's position in that
 * edition's year, never set against the latest. With no area selected it
 * summarises the edition's own small areas across the whole selection. It
 * stays in place while nothing matches, so the cards below never move as areas
 * are hovered. A domain chosen for this edition shows that domain's score in
 * its own year.
 */
function EarlierEditionCard({
	deprivation,
	edition,
	domain,
	dataset,
	aggregated,
	availableDatasets,
	selectedArea,
	comparedArea,
	codeMapper,
	activeDataset,
	setActiveViz,
}: {
	deprivation: DeprivationCardConfig;
	edition: NonNullable<DeprivationCardConfig["edition"]>;
	domain: { id: string; label: string } | undefined;
	dataset: DeprivationDataset;
	/** The edition's summary of the whole selection. */
	aggregated: Summary | null;
	availableDatasets: ChartComponentProps["availableDatasets"];
	selectedArea: ChartComponentProps["selectedArea"];
	comparedArea: ChartComponentProps["selectedArea"];
	codeMapper: ChartComponentProps["codeMapper"];
	activeDataset: ChartComponentProps["activeDataset"];
	setActiveViz: ChartComponentProps["setActiveViz"];
}) {
	const datasets =
		(availableDatasets as unknown as {
			[year: string]: DeprivationDataset | undefined;
		}) ?? {};
	const latest = datasets[String(edition.latestYear)];
	const rowOf = (area: typeof selectedArea) =>
		latest
			? earlierEditionRows({
					config: {
						...deprivation,
						earlierEditions: deprivation.earlierEditions && {
							...deprivation.earlierEditions,
							editions: [edition],
						},
					},
					latest,
					datasets,
					selectedArea: area,
					codeMapper,
				})[0]
			: undefined;
	const { view, emptyMessage } =
		selectedArea === null
			? selectionView(aggregated)
			: editionView(rowOf(selectedArea));
	const attribution = `${edition.attribution}\n\n${EDITIONS_NOTE}`;
	if (domain)
		return (
			<DomainScoreCard
				deprivation={deprivation}
				attribution={attribution}
				measure={domain}
				dataset={dataset}
				// Only an area the edition matches, as for its overall rank.
				resolved={
					view === null
						? null
						: resolveDeprivation<Record, Summary>({
								aggregated,
								ladStats:
									(dataset[deprivation.summaryField] as {
										[code: string]: Summary;
									}) ?? {},
								selectedArea,
								fineArea: {
									type: deprivation.areaType,
									records: dataset.data,
								},
								codeMapper,
							})
				}
				emptyMessage={emptyMessage}
				activeDataset={activeDataset}
				setActiveViz={setActiveViz}
			/>
		);
	return (
		<DeprivationChart
			index={{
				...deprivation,
				// An edition shows ranks, scaled to the areas it ranks.
				metric: "rank",
				metricMaximum: edition.areaCount,
				attribution,
			}}
			dataset={dataset}
			activeDataset={activeDataset}
			view={view}
			compared={comparedArea && editionView(rowOf(comparedArea)).view}
			emptyMessage={emptyMessage}
			setActiveViz={setActiveViz}
		/>
	);
}

function DomainScoreCard({
	deprivation,
	attribution,
	measure,
	dataset,
	resolved,
	emptyMessage,
	activeDataset,
	setActiveViz,
}: {
	deprivation: DeprivationCardConfig;
	attribution: string;
	measure: { id: string; label: string };
	dataset: DeprivationDataset;
	resolved: ReturnType<typeof resolveDeprivation<Record, Summary>>;
	/** What to say in place of a value, where there is none. */
	emptyMessage?: string;
	activeDataset: ChartComponentProps["activeDataset"];
	setActiveViz: ChartComponentProps["setActiveViz"];
}) {
	const value =
		resolved?.kind === "area"
			? numberAt(resolved.record, measure.id)
			: (resolved?.summary.domainScores?.[measure.id] ?? null);
	const isSummary = resolved?.kind === "summary";
	return (
		<ChartCard
			boundaries={dataset}
			coverage={deprivation.region}
			heading={`${measure.label} [${dataset.year}]`}
			accent="#f59e0b"
			isActive={activeDataset?.id === dataset.id}
			title={
				isSummary
					? `${attribution}\n\nThe average is weighted by population.`
					: attribution
			}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					datasetType: dataset.type,
					datasetYear: dataset.year,
				})
			}
		>
			<ChartCardValueBar
				hasData={value !== null}
				value={value === null ? "" : value.toFixed(3)}
				// One short label: a second beside it wraps and grows the card.
				unit={isSummary ? "average score" : "LSOA score"}
				barWidth={0}
				emptyMessage={emptyMessage}
			/>
		</ChartCard>
	);
}

type EditionView = { view: DeprivationView | null; emptyMessage?: string };

/** What an earlier edition's card shows for the whole selection. */
const selectionView = (summary: Summary | null): EditionView => ({
	view: summary && { kind: "summary", summary },
});

/** What an earlier edition's card shows for one row, or says in its place. */
function editionView(row: EarlierEditionRow | undefined): EditionView {
	if (row === undefined) return { view: null };
	switch (row.kind) {
		case "area":
			return {
				view: {
					kind: "area",
					decile: row.decile,
					detail:
						row.rank === null
							? null
							: { kind: "rank", value: row.rank },
				},
			};
		case "summary":
			return {
				view: {
					kind: "summary",
					summary: {
						mostDeprivedCount: row.mostDeprivedCount,
						areaCount: row.areaCount,
					},
				},
			};
		case "noMatch":
			return {
				view: null,
				emptyMessage: "Boundaries changed, no direct match",
			};
	}
}
