"use client";
import PopulationDensityChart from "./density/PopulationDensityChart";
import AgeDistribution from "./age/AgeDistribution";
import Gender from "./gender/Gender";
import type { ChartComponentProps } from "@/components/charts/chartComponentTypes";
import type { AggregatedPopulationData, PopulationDataset } from "@/lib/types";

// Undefined until the population payload arrives, as the cards render while
// it loads.
const populationDataset = (props: ChartComponentProps) =>
	props.availableDatasets[props.year] as PopulationDataset | undefined;
const populationAggregation = (props: ChartComponentProps) =>
	props.aggregatedData as Record<number, AggregatedPopulationData> | null;

export function PopulationDensityRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset) return null;
	return (
		<PopulationDensityChart
			dataset={dataset}
			aggregatedData={populationAggregation(props)}
			boundaryData={props.boundaryData}
			selectedArea={props.selectedArea}
			codeMapper={props.codeMapper}
			location={props.location}
			activeViz={props.activeViz}
			setActiveViz={props.setActiveViz}
		/>
	);
}

export function PopulationAgeRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset) return null;
	return (
		<AgeDistribution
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

export function PopulationGenderRegistryChart(props: ChartComponentProps) {
	const dataset = populationDataset(props);
	if (!dataset) return null;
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
