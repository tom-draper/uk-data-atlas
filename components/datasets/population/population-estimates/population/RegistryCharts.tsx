"use client";
import PopulationDensityChart from "./density/PopulationDensityChart";
import AgeDistribution from "./age/AgeDistribution";
import Gender from "./gender/Gender";
import type { ChartComponentProps } from "@/components/charts/chartComponentTypes";
import { ChartCard } from "@/components/charts/ChartCard";
import { ChartContentPlaceholder } from "@/components/charts/ChartLoadingPlaceholder";
import type { AggregatedPopulationData, PopulationDataset } from "@/lib/types";

// Undefined until the population payload arrives, as the cards render while
// it loads (as a LoadingCard).
const populationDataset = (props: ChartComponentProps) =>
	props.availableDatasets[props.year] as PopulationDataset | undefined;
const populationAggregation = (props: ChartComponentProps) =>
	props.aggregatedData as Record<number, AggregatedPopulationData> | null;

/**
 * A card the size of the loaded one, drawn while the population payload is
 * on its way: drawing nothing let the cards below jump when it landed, a
 * layout shift counted against the page's Core Web Vitals. The heights match
 * each chart's content area.
 */
function LoadingCard({
	heading,
	heightClassName,
}: {
	heading: string;
	heightClassName: string;
}) {
	return (
		<ChartCard
			heading={heading}
			accent={null}
			isActive={false}
			onClick={() => {}}
		>
			<div className={heightClassName}>
				<ChartContentPlaceholder className="size-full" />
			</div>
		</ChartCard>
	);
}

export function PopulationDensityRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset)
		return (
			<LoadingCard
				heading={`Population Density [${props.year}]`}
				heightClassName="h-14"
			/>
		);
	return (
		<PopulationDensityChart
			dataset={dataset}
			aggregatedData={populationAggregation(props)}
			boundaryData={props.boundaryData}
			selectedArea={props.selectedArea}
			comparedArea={props.comparedArea}
			codeMapper={props.codeMapper}
			location={props.location}
			activeViz={props.activeViz}
			setActiveViz={props.setActiveViz}
		/>
	);
}

export function PopulationAgeRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset)
		return (
			<LoadingCard
				heading={`Age Distribution [${props.year}]`}
				heightClassName="h-26"
			/>
		);
	return (
		<AgeDistribution
			dataset={dataset}
			aggregatedData={populationAggregation(props)}
			selectedArea={props.selectedArea}
			comparedArea={props.comparedArea}
			codeMapper={props.codeMapper}
			location={props.location}
			activeViz={props.activeViz}
			setActiveViz={props.setActiveViz}
		/>
	);
}

export function PopulationGenderRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset)
		return (
			<LoadingCard
				heading={`Gender [${props.year}]`}
				heightClassName="h-25"
			/>
		);
	return (
		<Gender
			dataset={dataset}
			aggregatedData={populationAggregation(props)}
			selectedArea={props.selectedArea}
			codeMapper={props.codeMapper}
			location={props.location}
			activeViz={props.activeViz}
			setActiveViz={props.setActiveViz}
		/>
	);
}
