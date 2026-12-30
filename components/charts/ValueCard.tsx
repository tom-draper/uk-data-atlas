"use client";

import { formatDatasetCoverage } from "@/lib/datasets/coverage";
import { ChartCard } from "@/components/charts/ChartCard";
import { ChartCardValueBar } from "@/components/charts/ChartCardValueBar";
import { ChartDataPlaceholder } from "@/components/charts/ChartDataPlaceholder";
import { MetricPill } from "@/components/charts/MetricPill";
import { IncomeCardBackground } from "@/components/datasets/economy/earnings-and-income/income/IncomeCardBackground";
import {
	isLocalAuthorityEstimate,
	LOCAL_AUTHORITY_ESTIMATE_NOTE,
} from "@/components/charts/LocalAuthorityEstimateIndicator";
import { CompareLabel } from "@/components/charts/CompareMarker";
import { useIsPinnedCard } from "@/components/charts/CardPlacementContext";
import { PlaceFigure } from "@/components/charts/PlaceFigure";
import type { ChartComponentProps } from "@/components/charts/chartComponentTypes";
import { useCurrentMapOptions } from "@/lib/context/MapOptionsContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import type { ValueCardConfig } from "@/lib/datasets/valueCard";
import {
	groupLsoasByLocalAuthority,
	resolveValueCardStats,
} from "@/lib/cards/valueCardStats";
import { useLsoaToLad } from "@/lib/areas/useLsoaToLad";
import { useNationCensusCard } from "@/lib/population/useNationCensusCard";
import { useMemo } from "react";
import { useHeatmapValueColor } from "@/lib/cards/useHeatmapValueColor";
import type { ActiveViz } from "@/lib/types";
import type { NumericMapOptionsKey } from "@/lib/types/mapOptions";
import NoDataText from "@/components/charts/NoDataText";

type CardDataset = {
	id: string;
	type: string;
	year: number;
	boundaryType: string;
	boundaryYear: number;
	data: Record<string, unknown>;
};

const formatters = new Map<number, Intl.NumberFormat>();

const formatterFor = (digits: number) => {
	let formatter = formatters.get(digits);
	if (!formatter) {
		formatter = new Intl.NumberFormat("en-GB", {
			maximumFractionDigits: digits,
			minimumFractionDigits: digits,
		});
		formatters.set(digits, formatter);
	}
	return formatter;
};

/**
 * A pills card's height with every line filled in, so one with no figures or
 * no second line for the hovered area keeps it. A long unit takes two lines.
 */
const pillsMinHeight = (unit: string | undefined) =>
	(unit?.length ?? 0) > 14 ? "min-h-[98px]" : "min-h-[83px]";

const formatValue = (config: ValueCardConfig, value: number) => {
	if (config.format) return config.format(value);
	return `${config.prefix ?? ""}${formatterFor(config.digits ?? 0).format(value)}`;
};

/**
 * The shared card for datasets declared with `chart.card`: one headline value,
 * a bar scaled against the card's maximum and an optional secondary note.
 */
export default function ValueCard({
	card: defaultCard,
	cardForOptions,
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	comparedArea,
	year,
	codeMapper,
	setActiveViz,
	location,
}: ChartComponentProps) {
	const isDark = useIsDark();
	const isPinned = useIsPinnedCard();
	const options = useCurrentMapOptions();
	const card = cardForOptions?.(options) ?? defaultCard;
	const dataset = (
		availableDatasets as Record<string, CardDataset> | undefined
	)?.[year];
	const isActive =
		!!dataset &&
		activeDataset?.type === dataset.type &&
		activeDataset.id === dataset.id;
	const lsoaToLad = useLsoaToLad(
		card?.fromLsoas ? dataset?.boundaryYear : undefined,
	);
	const lsoasByLad = useMemo(
		() =>
			dataset && lsoaToLad
				? groupLsoasByLocalAuthority(dataset.data, lsoaToLad)
				: null,
		[dataset, lsoaToLad],
	);
	// An area in a nation the dataset leaves out is read from that nation's
	// own census, labelled with its year and publisher.
	const nation = useNationCensusCard(
		card,
		selectedArea,
		codeMapper,
		location,
	);
	const resolved = nation
		? nation.stats
			? { stats: nation.stats, viaLocalAuthority: false }
			: null
		: card && dataset
			? resolveValueCardStats(
					card,
					dataset,
					aggregatedData?.[year],
					selectedArea,
					codeMapper,
					isActive,
					lsoasByLad,
				)
			: null;
	// A nation's own census counts differently, so nothing is set against it.
	const compared =
		card && dataset && comparedArea && !nation
			? resolveValueCardStats(
					card,
					dataset,
					aggregatedData?.[year],
					comparedArea,
					codeMapper,
					isActive,
					lsoasByLad,
				)?.stats.value
			: undefined;
	const place =
		isPinned && card && dataset && !nation
			? resolveValueCardStats(
					card,
					dataset,
					aggregatedData?.[year],
					null,
					codeMapper,
					isActive,
				)?.stats.value
			: undefined;
	const color = useHeatmapValueColor(
		(card?.colorKey ?? dataset?.type) as NumericMapOptionsKey | undefined,
		resolved?.stats.value,
	);
	if (!card || !dataset) return null;

	const period = nation
		? (nation.period ?? nation.nation)
		: (card.period ?? dataset.year);
	const heading = `${card.heading} [${period}]`;
	const emptyMessage = nation?.status === "ready" ? nation.note : undefined;
	const value = resolved?.stats.value;
	const widthOf = (figure: number) =>
		Math.max(0, Math.min(100, (figure / card.maximum) * 100));

	return (
		<ChartCard
			boundaries={nation ? nation.boundaries : dataset}
			coverage={
				nation
					? `Here: ${nation.nation}. Elsewhere: ${formatDatasetCoverage(dataset) ?? card.coverage ?? "England & Wales"}, counted in ${card.period ?? dataset.year}.`
					: (formatDatasetCoverage(dataset) ?? card.coverage)
			}
			heading={heading}
			headingClassName="min-w-0 truncate"
			headingTitle={card.headingTitle ?? heading}
			estimateNote={
				isLocalAuthorityEstimate(
					selectedArea,
					resolved?.viaLocalAuthority === true,
				)
					? LOCAL_AUTHORITY_ESTIMATE_NOTE
					: undefined
			}
			accent={card.accent ?? (resolved ? color : null)}
			background={
				card.background === "income" ? (
					<IncomeCardBackground income={value ?? null} />
				) : undefined
			}
			isActive={isActive}
			minHeightClassName={
				card.layout === "pills" ? pillsMinHeight(card.unit) : undefined
			}
			title={nation ? nation.source || undefined : card.source}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					datasetType: dataset.type as ActiveViz["datasetType"],
					datasetYear: dataset.year,
				})
			}
		>
			{card.layout === "pills" ? (
				value === undefined ? (
					<ChartDataPlaceholder />
				) : (
					<div className="flex items-end justify-between gap-1.5 flex-1">
						<div className="flex flex-col gap-0.5">
							<div className="flex items-baseline gap-1">
								<span
									className="text-2xl font-bold leading-none"
									style={{ color: card.accent }}
								>
									{formatValue(card, value)}
								</span>
								<span
									className={`text-[10px] ${isDark ? "text-gray-400" : "text-gray-500"}`}
								>
									{card.unit}
								</span>
							</div>
							{compared !== undefined ? (
								<CompareLabel>
									{formatValue(card, compared)}
								</CompareLabel>
							) : (
								resolved?.stats.secondary && (
									<span
										className={`text-[10px] ${isDark ? "text-gray-400" : "text-gray-500"}`}
									>
										{resolved.stats.secondary}
									</span>
								)
							)}
						</div>
						<div className="flex gap-1 shrink-0">
							{resolved?.stats.pills?.map((pill) => (
								<MetricPill
									key={pill.label}
									label={pill.label}
									value={pill.value}
									unit={pill.unit}
									format={(number) =>
										number.toFixed(pill.digits)
									}
								/>
							))}
						</div>
					</div>
				)
			) : card.layout === "centered" ? (
				<div className="relative flex justify-center items-center flex-1 z-10">
					<div
						className={
							value !== undefined
								? `text-xl font-bold bg-transparent px-2 rounded ${isDark ? "text-gray-100" : "text-gray-800"}`
								: `text-xs pt-0.5 ${isDark ? "text-gray-400" : "text-gray-400/80"}`
						}
					>
						{value !== undefined ? (
							formatValue(card, value)
						) : (
							<NoDataText />
						)}
					</div>
					{value !== undefined && compared !== undefined && (
						<CompareLabel className="absolute right-0 bottom-0.5">
							{formatValue(card, compared)}
						</CompareLabel>
					)}
				</div>
			) : (
				<ChartCardValueBar
					hasData={value !== undefined}
					value={value !== undefined ? formatValue(card, value) : "—"}
					unit={card.unit}
					secondary={
						nation?.stats
							? [resolved?.stats.secondary, nation.note]
									.filter(Boolean)
									.join(". ")
							: resolved?.stats.secondary
					}
					emptyMessage={emptyMessage}
					loading={nation?.status === "loading"}
					barWidth={value !== undefined ? widthOf(value) : 0}
					comparedWidth={
						compared !== undefined ? widthOf(compared) : undefined
					}
					barColor={color ?? undefined}
				/>
			)}
			{isPinned && (
				<PlaceFigure
					value={
						place === undefined ? null : formatValue(card, place)
					}
				/>
			)}
		</ChartCard>
	);
}
