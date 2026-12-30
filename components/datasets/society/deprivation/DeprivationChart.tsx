"use client";
import type { ActiveViz, Dataset } from "@lib/types";
import type {
	DeprivationSummary,
	ScoredDeprivationSummary,
} from "@uk-data-atlas/datasets";
import DecileChart from "./DecileChart";
import { formatCount } from "@/lib/utils/formatCount";
import type {
	DeprivationDetail,
	DeprivationIndex,
} from "@/lib/datasets/deprivationCard";

export type { DeprivationDetail, DeprivationIndex };

/** One small area as published, or a group of them summarised. */
export type DeprivationView =
	| { kind: "area"; decile: number | null; detail: DeprivationDetail | null }
	| {
			kind: "summary";
			summary: DeprivationSummary | ScoredDeprivationSummary;
	  };

/**
 * By construction a tenth of a nation's areas sit in its most deprived tenth,
 * so a group at 10% is typical. The colour scale puts that at its midpoint and
 * saturates at twice the national rate.
 */
const TYPICAL_SHARE = 0.1;

/** How far along its bar a score sits, on the same scale for one area or many. */
const scoreBarWidth = (index: DeprivationIndex, score: number) =>
	Math.max(0, Math.min(100, (score / index.metricMaximum) * 100));

export function summaryDisplay(
	index: DeprivationIndex,
	summary: DeprivationSummary | ScoredDeprivationSummary,
) {
	const share = summary.mostDeprivedCount / summary.areaCount;
	const sharePercent = `${Math.round(share * 100)}%`;
	// An index that publishes scores is summarised by its average score, so
	// the headline means the same thing as it does for one small area. The
	// share stays beneath it, since an average can hide a few very deprived
	// areas among many that are not.
	if (
		index.metric === "score" &&
		"averageScore" in summary &&
		summary.averageScore !== null
	) {
		const barWidth = scoreBarWidth(index, summary.averageScore);
		return {
			value: summary.averageScore.toFixed(1),
			unit: "average score",
			secondary: `${sharePercent} in most deprived 10%`,
			barWidth,
			severity: barWidth / 100,
		};
	}
	const severity = Math.min(1, share / (TYPICAL_SHARE * 2));
	return {
		value: sharePercent,
		unit: "in most deprived 10%",
		secondary: `${formatCount(summary.mostDeprivedCount)} of ${formatCount(summary.areaCount)} ${index.areaNoun}`,
		barWidth: severity * 100,
		severity,
	};
}

export function areaDisplay(
	index: DeprivationIndex,
	decile: number | null,
	detail: DeprivationDetail | null,
) {
	const hasDetail = detail !== null && Number.isFinite(detail.value);
	const barWidth = hasDetail
		? Math.max(
				0,
				Math.min(
					100,
					index.metric === "score"
						? scoreBarWidth(index, detail.value)
						: ((index.metricMaximum + 1 - detail.value) /
								index.metricMaximum) *
								100,
				),
			)
		: 0;
	// Shown as published: every index, and the API, puts the most deprived
	// tenth in decile 1. Colour comes from the rank or score, not from this.
	const displayDecile = decile === null ? null : Math.round(decile);
	return {
		hasData: decile !== null || hasDetail,
		value: hasDetail
			? detail.kind === "rank"
				? formatCount(Math.round(detail.value))
				: detail.value.toFixed(1)
			: (displayDecile ?? ""),
		unit: hasDetail ? detail.kind : "decile",
		secondary:
			hasDetail && displayDecile !== null
				? `Decile ${displayDecile}`
				: undefined,
		barWidth,
		severity: barWidth / 100,
		colorValue: !hasDetail,
	};
}

export function DeprivationChart({
	index,
	dataset,
	activeDataset,
	view,
	compared = null,
	emptyMessage,
	setActiveViz,
}: {
	index: DeprivationIndex;
	dataset: {
		id: string;
		type: Dataset["type"];
		year: number;
		boundaryType: string;
		boundaryYear: number;
	};
	activeDataset: Dataset | null;
	view: DeprivationView | null;
	/** The clicked area, while another is hovered. */
	compared?: DeprivationView | null;
	/** What to say in place of a value, where there is none. */
	emptyMessage?: string;
	setActiveViz: (value: ActiveViz) => void;
}) {
	const displayOf = (of: DeprivationView) =>
		of.kind === "summary"
			? { hasData: true, ...summaryDisplay(index, of.summary) }
			: areaDisplay(index, of.decile, of.detail);
	const display = view === null ? null : displayOf(view);
	// One small area and a summary of many can be on different scales.
	const comparedDisplay =
		compared !== null && compared.kind === view?.kind
			? displayOf(compared)
			: null;

	return (
		<DecileChart
			boundaries={dataset}
			title={index.attribution}
			heading={`Deprivation (${index.label}) [${dataset.year}]`}
			region={index.region}
			hasData={display?.hasData ?? false}
			value={display?.value ?? ""}
			unit={display?.unit ?? "decile"}
			secondary={display?.secondary}
			barWidth={display?.barWidth ?? 0}
			comparedWidth={
				comparedDisplay?.hasData ? comparedDisplay.barWidth : undefined
			}
			severity={display?.severity ?? 0}
			colorValue={
				display !== null &&
				"colorValue" in display &&
				display.colorValue
			}
			isActive={
				activeDataset?.type === index.datasetType &&
				activeDataset.id === dataset.id
			}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					datasetType: dataset.type,
					datasetYear: dataset.year,
				})
			}
			emptyMessage={emptyMessage}
		/>
	);
}
