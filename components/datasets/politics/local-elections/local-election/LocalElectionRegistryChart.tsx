"use client";
import {
	ActiveViz,
	AggregatedLocalElectionData,
	Dataset,
	LocalElectionDataset,
	SelectedArea,
} from "@lib/types";
import type { PopulationCodeResolver } from "@/lib/data/boundaries/codeMapper";
import { useExcludedCategories } from "@/lib/context/ExcludedCategoriesContext";
import { computeLocalElectionYearData } from "@/lib/elections/local";
import LocalElectionResultChart from "./LocalElectionResultChart";

interface LocalElectionRegistryChartProps {
	activeDataset: Dataset | null;
	availableDatasets: Record<string, LocalElectionDataset>;
	aggregatedData: Record<number, AggregatedLocalElectionData> | null;
	selectedArea: SelectedArea | null;
	comparedArea?: SelectedArea | null;
	codeMapper?: PopulationCodeResolver;
	year: number;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
}

export default function LocalElectionRegistryChart({
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	comparedArea = null,
	codeMapper,
	year,
	setActiveViz,
}: LocalElectionRegistryChartProps) {
	const { excludedLocalParties, selectedLocalParty } =
		useExcludedCategories();
	const isActive =
		activeDataset?.type === "local-election" &&
		activeDataset.id === `local-election${year}`;

	const resultsOf = (area: SelectedArea | null) =>
		computeLocalElectionYearData(
			year,
			availableDatasets?.[year],
			aggregatedData,
			area,
			codeMapper,
			codeMapper?.getWardsForLad,
			codeMapper?.getWardsForConstituency,
			codeMapper?.getMappingGeneration() ?? 0,
			// The legend filter belongs to the dataset on the map, so other years
			// keep showing their full results.
			isActive ? excludedLocalParties : undefined,
			isActive ? selectedLocalParty : undefined,
		);
	const data = resultsOf(selectedArea);
	const compared = comparedArea ? resultsOf(comparedArea) : null;

	return (
		<LocalElectionResultChart
			data={data}
			compared={compared?.partyData}
			isActive={isActive}
			setActiveViz={setActiveViz}
		/>
	);
}
