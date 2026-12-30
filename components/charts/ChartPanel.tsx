// components/ChartPanel.tsx
"use client";
import {
	Dataset,
	Datasets,
	ActiveViz,
	SelectedArea,
	BoundaryData,
} from "@lib/types";
import { CustomDataset } from "@/lib/types/custom";
import { NetworkDataset } from "@/lib/types/network";
import { MapManager } from "@/lib/map/manager/mapManager";
import type { CodeMapper } from "@/lib/data/boundaries/codeMapper";
import TransportCards from "../transport/TransportCards";
import CustomSection from "../custom/CustomSection";
import ChartSections from "./ChartSections";
import { ChartLoadingProvider } from "./ChartLoadingPlaceholder";
import { ChartVisibilityProvider } from "@/lib/context/ChartVisibilityContext";
import { CARDS_OUTSIDE_THE_REGISTRY } from "@/lib/datasets/chartSections";
import ChartSettings from "./ChartSettings";
import { ChartPanelShell } from "./ChartPanelShell";
import { PinnedCard } from "./PinnedCard";
import ActiveChartCard from "../ui-overlay/ActiveChartCard";

interface ChartPanelProps {
	selectedArea: SelectedArea | null;
	comparedArea: SelectedArea | null;
	activeDataset: Dataset | null;
	boundaryData: BoundaryData;
	datasets: Datasets;
	customDatasets: CustomDataset[];
	addCustomDataset: (dataset: CustomDataset) => void;
	roadSafetyDatasets: CustomDataset[];
	networkDatasets: NetworkDataset[];
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	chartsLoading: boolean;
	codeMapper?: CodeMapper;
	mapManager: MapManager | null;
	location: string;
	/** Leaves out the panel's header and footer, as in the mobile layout. */
	cardsOnly?: boolean;
}

function ChartPanelContent({
	selectedArea,
	comparedArea,
	activeDataset,
	boundaryData,
	datasets,
	customDatasets,
	addCustomDataset,
	roadSafetyDatasets,
	networkDatasets,
	activeViz,
	setActiveViz,
	chartsLoading,
	codeMapper,
	mapManager,
	location,
	cardsOnly,
}: ChartPanelProps) {
	const hasTransportLayers =
		roadSafetyDatasets.length > 0 || networkDatasets.length > 0;

	return (
		<ChartPanelShell cardsOnly={cardsOnly}>
			{(settingsOpen, closeSettings) =>
				settingsOpen ? (
					<ChartSettings onClose={closeSettings} />
				) : (
					<>
						{!cardsOnly && (
							<PinnedCard>
								<ActiveChartCard
									activeDataset={activeDataset}
									datasets={datasets}
									customDatasets={customDatasets}
									roadSafetyDatasets={roadSafetyDatasets}
									networkDatasets={networkDatasets}
									activeViz={activeViz}
									setActiveViz={setActiveViz}
									chartsLoading={chartsLoading}
									selectedArea={selectedArea}
									comparedArea={comparedArea}
									boundaryData={boundaryData}
									codeMapper={codeMapper}
									mapManager={mapManager}
									location={location}
								/>
							</PinnedCard>
						)}
						{/* The pinned card is not repeated in its section, and a
					    section with no other card goes with it. */}
						<div
							className={`space-y-3.5 flex-1 px-3 pb-3 max-md:pt-0.5 overflow-y-auto scroll-container ${cardsOnly ? "" : "[&_[data-active=true]]:hidden [&>*:has([data-active=true]):not(:has(button:not([data-active=true])))]:hidden"}`}
						>
							<ChartLoadingProvider loading={chartsLoading}>
								<ChartSections
									activeDataset={activeDataset}
									datasets={datasets}
									selectedArea={selectedArea}
									comparedArea={comparedArea}
									codeMapper={codeMapper}
									activeViz={activeViz}
									setActiveViz={setActiveViz}
									aggregator={
										mapManager?.datasetAggregator ?? null
									}
									boundaryData={boundaryData}
									location={location}
									extras={{
										[CARDS_OUTSIDE_THE_REGISTRY
											.transportLayers.theme]:
											hasTransportLayers ? (
												<TransportCards
													roadSafetyDatasets={
														roadSafetyDatasets
													}
													networkDatasets={
														networkDatasets
													}
													activeViz={activeViz}
													setActiveViz={setActiveViz}
													location={location}
													mapManager={mapManager}
												/>
											) : undefined,
									}}
								/>
								<CustomSection
									customDatasets={customDatasets}
									addCustomDataset={addCustomDataset}
									selectedArea={selectedArea}
									activeViz={activeViz}
									setActiveViz={setActiveViz}
									codeMapper={codeMapper}
									mapManager={mapManager}
									boundaryData={boundaryData}
									location={location}
								/>
							</ChartLoadingProvider>
						</div>
					</>
				)
			}
		</ChartPanelShell>
	);
}

export default function ChartPanel(props: ChartPanelProps) {
	return (
		<ChartVisibilityProvider>
			<ChartPanelContent {...props} />
		</ChartVisibilityProvider>
	);
}
