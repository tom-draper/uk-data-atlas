"use client";

import type { ReactNode } from "react";
import type { DatasetTheme, DatasetTopic } from "@uk-data-atlas/datasets";
import { useChartVisibility } from "@/lib/context/ChartVisibilityContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import { CHART_PANEL_SECTIONS } from "@/lib/datasets/chartSections";
import { CardSectionContext } from "./CardSectionContext";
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
	showBorder: boolean;
	extra?: ReactNode;
};

function ChartSection({
	theme,
	topic,
	title,
	showBorder,
	extra,
	...props
}: ChartSectionProps) {
	const { visibility } = useChartVisibility();
	const isDark = useIsDark();
	const hasCharts = hasVisibleChart(theme, visibility, topic);
	if (!hasCharts && !extra) return null;

	return (
		<div
			className={`space-y-2 ${showBorder ? "border-t pt-2" : "pt-2"} ${
				isDark ? "border-white/10" : "border-gray-200/80"
			}`}
		>
			<h3
				className={`text-xs font-bold ${isDark ? "text-gray-200" : "text-gray-800"}`}
			>
				{title}
			</h3>
			{hasCharts && (
				<CardSectionContext value={topic !== undefined}>
					<ChartCards
						theme={theme}
						topic={topic}
						visibility={visibility}
						{...props}
					/>
				</CardSectionContext>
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
	return CHART_PANEL_SECTIONS.map(({ key, theme, topic, title }, index) => (
		<ChartSection
			key={key}
			theme={theme}
			topic={topic}
			title={title}
			showBorder={index > 0}
			extra={lastOfTheme.get(theme) === key ? extras?.[theme] : undefined}
			{...props}
		/>
	));
}
