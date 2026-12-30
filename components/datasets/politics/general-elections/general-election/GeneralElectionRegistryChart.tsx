"use client";
import {
	ActiveViz,
	AggregatedGeneralElectionData,
	Dataset,
	SelectedArea,
} from "@lib/types";
import { useExcludedCategories } from "@/lib/context/ExcludedCategoriesContext";
import {
	computeGeneralElectionYearData,
	type GeneralElectionChartDataset,
} from "@/lib/elections/general";
import type { ConstituencyResolver } from "@/lib/areas/selectedAreaConstituency";
import GeneralElectionResultChart from "./GeneralElectionResultChart";

interface GeneralElectionRegistryChartProps {
	activeDataset: Dataset | null;
	availableDatasets: Record<string, GeneralElectionChartDataset>;
	aggregatedData: Record<number, AggregatedGeneralElectionData> | null;
	selectedArea: SelectedArea | null;
	comparedArea?: SelectedArea | null;
	codeMapper?: ConstituencyResolver;
	year: number;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
}

export default function GeneralElectionRegistryChart({
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	comparedArea = null,
	codeMapper,
	year,
	setActiveViz,
}: GeneralElectionRegistryChartProps) {
	const { excludedGeneralParties, selectedGeneralParty } =
		useExcludedCategories();
	const isActive =
		activeDataset?.type === "general-election" &&
		activeDataset.id === `general-election-${year}`;

	const resultsOf = (area: SelectedArea | null) =>
		computeGeneralElectionYearData(
			year,
			availableDatasets?.[year],
			aggregatedData,
			area,
			codeMapper,
			// The legend filter belongs to the dataset on the map, so other years
			// keep showing their full results.
			isActive ? excludedGeneralParties : undefined,
			isActive ? selectedGeneralParty : undefined,
		);
	const data = resultsOf(selectedArea);
	const compared = comparedArea ? resultsOf(comparedArea) : null;

	return (
		<GeneralElectionResultChart
			data={data}
			compared={compared?.partyData}
			selectedArea={selectedArea}
			isActive={isActive}
			setActiveViz={setActiveViz}
		/>
	);
}
