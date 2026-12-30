"use client";

import { useState, type ReactNode } from "react";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle } from "@/lib/ui/panelTheme";
import GlassOverlays from "../panels/GlassOverlays";
import PanelHeader from "../panels/PanelHeader";

export function ChartPanelShell({
	children,
	cardsOnly = false,
}: {
	children: (settingsOpen: boolean, closeSettings: () => void) => ReactNode;
	/**
	 * Leaves out the header, as in the mobile layout, which draws
	 * the header above the pinned card.
	 */
	cardsOnly?: boolean;
}) {
	const isDark = useIsDark();
	const [settingsOpen, setSettingsOpen] = useState(false);

	return (
		<div className="pointer-events-auto flex flex-col h-full w-full md:w-[340px] md:p-3.5 lg:w-[378px]">
			<div
				className={`rounded-xl h-full flex flex-col relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
				style={glassStyle(isDark)}
			>
				<GlassOverlays isDark={isDark} />
				<div
					className="relative flex flex-col h-full"
					style={{ zIndex: 1 }}
				>
					{!cardsOnly && (
						<PanelHeader
							settingsOpen={settingsOpen}
							onToggleSettings={() =>
								setSettingsOpen((open) => !open)
							}
						/>
					)}
					{children(settingsOpen, () => setSettingsOpen(false))}
				</div>
			</div>
		</div>
	);
}
