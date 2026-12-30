"use client";

import type { ReactNode } from "react";
import type { DatasetTheme, DatasetTopic } from "@uk-data-atlas/datasets";
import { useChartVisibility } from "@/lib/context/ChartVisibilityContext";
import { usePanelContext } from "@/lib/context/PanelContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import { CHART_PANEL_SECTIONS } from "@/lib/datasets/chartSections";
import { CardRowContext } from "./CardPlacementContext";
import ChartCards, {
	hasVisibleChart,
	type ChartCardsProps,
} from "./ChartCards";

type ChartSectionsProps = Omit<
	ChartCardsProps,
	"theme" | "topic" | "visibility"
> & {
	/**
	 * Cards that are not registry charts, shown after a section's charts under
	 * the same heading, such as the transport map layers. `undefined` when
	 * there is nothing to add.
	 */
	extras?: Partial<Record<DatasetTheme, ReactNode>>;
};

type ChartSectionProps = Omit<
	ChartCardsProps,
	"theme" | "topic" | "visibility"
> & {
	theme: DatasetTheme;
	topic?: DatasetTopic;
	title: string;
	extra?: ReactNode;
};

function ChartSection({
	theme,
	topic,
	title,
	extra,
	...props
}: ChartSectionProps) {
	const { visibility } = useChartVisibility();
	const isDark = useIsDark();
	const { unconvertedArea } = usePanelContext();
	const hasCharts = hasVisibleChart(theme, visibility, topic);
	if (!hasCharts && !extra) return null;

	return (
		<div className="chart-section space-y-2">
			<h3
				className={`text-[13px] font-semibold ${isDark ? "text-gray-200" : "text-gray-800"}`}
			>
				{title}
				<span
					className={`chart-section-empty ml-2 text-xs font-normal ${isDark ? "text-gray-400" : "text-gray-500"}`}
				>
					{unconvertedArea
						? "Can't be converted here"
						: "No figures for this area"}
				</span>
			</h3>
			{hasCharts && (
				<CardRowContext value>
					<div className="flex flex-wrap gap-2 *:w-full">
						<ChartCards
							theme={theme}
							topic={topic}
							visibility={visibility}
							{...props}
						/>
					</div>
				</CardRowContext>
			)}
			{extra}
		</div>
	);
}

export default function ChartSections({
	extras,
	...props
}: ChartSectionsProps) {
	// A theme's extra cards follow its last section.
	const lastOfTheme = new Map(
		CHART_PANEL_SECTIONS.map(({ theme, key }) => [theme, key]),
	);
	return CHART_PANEL_SECTIONS.map(({ key, theme, topic, title }) => (
		<ChartSection
			key={key}
			theme={theme}
			topic={topic}
			title={title}
			extra={lastOfTheme.get(theme) === key ? extras?.[theme] : undefined}
			{...props}
		/>
	));
}
