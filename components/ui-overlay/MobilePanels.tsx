"use client";
import { useState, type ComponentProps, type ReactNode } from "react";
import { PinnedCard } from "@/components/charts/PinnedCard";
import { AtlasMenu } from "@/components/panels/AtlasMenu";
import { AtlasSearch } from "@/components/panels/AtlasSearch";
import { GlassBox } from "@/components/panels/GlassBox";
import PanelHeader from "@/components/panels/PanelHeader";
import type { ActiveViz } from "@/lib/types";
import { BottomSheet } from "./BottomSheet";
import { QuickMaps } from "./QuickMaps";

interface MobilePanelsProps {
	search: ComponentProps<typeof AtlasSearch>;
	legend: ReactNode;
	mapButtons: ReactNode;
	activeChartCard: ReactNode;
	activeViz: ActiveViz;
	setActiveViz: (viz: ActiveViz) => void;
	renderCharts: (props: {
		setActiveViz: (viz: ActiveViz) => void;
		settings: { open: boolean; onClose: () => void };
	}) => ReactNode;
}

/**
 * The mobile layout: the search and legend at the top, and at the bottom a
 * sheet with the area's figure for the dataset on the map. Dragging the sheet
 * up shows every chart, and choosing one closes it on that dataset's map.
 */
export function MobilePanels({
	search,
	legend,
	mapButtons,
	activeChartCard,
	activeViz,
	setActiveViz,
	renderCharts,
}: MobilePanelsProps) {
	const [open, setOpen] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const changeOpen = (next: boolean) => {
		setOpen(next);
		if (!next) setSettingsOpen(false);
	};

	return (
		<>
			{/* Even gutters, kept clear of notches. */}
			<div className="absolute inset-x-0 top-[max(0.625rem,env(safe-area-inset-top))] z-30 px-2.5">
				<GlassBox className="flex h-12 flex-col justify-center pr-1.5 pl-3.5">
					<div className="flex items-center gap-1.5">
						<AtlasSearch
							{...search}
							bare
							placeholder="Search a place or postcode"
						/>
						<AtlasMenu />
					</div>
				</GlassBox>
			</div>
			<div className="absolute inset-x-0 top-[calc(max(0.625rem,env(safe-area-inset-top))+3.625rem)] px-2.5">
				{legend}
			</div>
			<div className="absolute inset-x-0 top-[calc(max(0.625rem,env(safe-area-inset-top))+3.625rem)] bottom-0 z-10">
				<BottomSheet
					open={open}
					onOpenChange={changeOpen}
					label="All charts"
					above={mapButtons}
					peek={
						<>
							<PanelHeader
								compact
								settingsOpen={settingsOpen}
								onToggleSettings={
									open
										? () => setSettingsOpen(!settingsOpen)
										: undefined
								}
								hint="Drag up for more"
							/>
							<div onClick={() => changeOpen(!open)}>
								<PinnedCard>{activeChartCard}</PinnedCard>
							</div>
							<QuickMaps
								location={search.selectedLocation}
								activeViz={activeViz}
								setActiveViz={setActiveViz}
							/>
						</>
					}
				>
					{renderCharts({
						setActiveViz: (viz) => {
							setActiveViz(viz);
							changeOpen(false);
						},
						settings: {
							open: settingsOpen,
							onClose: () => setSettingsOpen(false),
						},
					})}
				</BottomSheet>
			</div>
		</>
	);
}
