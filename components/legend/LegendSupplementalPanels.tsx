"use client";

import type { ComponentProps, ReactNode } from "react";
import { RangeControl } from "@/components/controls/RangeControl";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle, panelTheme } from "@/lib/helpers/panelTheme";
import GlassOverlays from "../GlassOverlays";

export function PercentageRangePanel({
	range,
	gradient,
	opacity,
	onRangeInput,
	onRangeChangeEnd,
}: {
	range: { min: number; max: number };
	gradient: string;
	opacity: number;
	onRangeInput: (min: number, max: number) => void;
	onRangeChangeEnd: () => void;
}) {
	const isDark = useIsDark();
	const theme = panelTheme(isDark);
	return (
		<div
			className={`pointer-events-auto rounded-md w-fit ml-auto relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
		>
			<GlassOverlays isDark={isDark} />
			<div
				className={`relative ${theme.section} p-1 overflow-hidden`}
				style={{ zIndex: 1 }}
			>
				<RangeControl
					min={0}
					max={100}
					currentMin={range.min}
					currentMax={range.max}
					gradient={gradient}
					labels={[
						`${range.max.toFixed(0)}%`,
						"",
						"",
						"",
						`${range.min.toFixed(0)}%`,
					]}
					opacity={opacity}
					onRangeInput={onRangeInput}
					onRangeChangeEnd={onRangeChangeEnd}
				/>
			</div>
		</div>
	);
}

type MeasureOption<Value extends string> = readonly [Value, string];

function GlassMeasurePanel({ children }: { children: ReactNode }) {
	const isDark = useIsDark();
	const theme = panelTheme(isDark);
	return (
		<div
			className={`pointer-events-auto rounded-md w-fit ml-auto relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
		>
			<GlassOverlays isDark={isDark} />
			<div
				className={`relative ${theme.section} rounded-sm p-1 text-xs`}
				style={{ zIndex: 1 }}
			>
				{children}
			</div>
		</div>
	);
}

function SegmentedMeasureOptions<Value extends string>({
	measure,
	measures,
	onChange,
	vertical = false,
	label,
}: {
	measure: Value;
	measures: readonly MeasureOption<Value>[];
	onChange: (measure: Value) => void;
	vertical?: boolean;
	label?: string;
}) {
	const isDark = useIsDark();
	const selectedClass = isDark
		? "border-white/25 bg-white/15 text-gray-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),inset_0_-1px_0_rgba(0,0,0,0.18),0_2px_5px_rgba(0,0,0,0.28)]"
		: "border-white/60 bg-white/35 text-gray-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1px_0_rgba(0,0,0,0.06),0_2px_5px_rgba(15,23,42,0.14)]";

	return (
		<div
			className={
				label ? "grid grid-cols-2" : vertical ? "flex flex-col" : "flex"
			}
			role={label ? "group" : undefined}
			aria-label={label}
		>
			{measures.map(([value, text]) => {
				const isSelected = measure === value;
				return (
					<button
						type="button"
						key={value}
						aria-pressed={isSelected}
						onClick={() => onChange(value)}
						className={`cursor-pointer rounded-sm border px-2 py-1 ${vertical ? "text-left" : ""} backdrop-blur-md transition-all duration-200 ${isSelected ? selectedClass : isDark ? "border-transparent text-gray-400 hover:bg-white/10" : "border-transparent text-gray-500 hover:bg-white/20"}`}
					>
						{text}
					</button>
				);
			})}
		</div>
	);
}

function GlassSegmentedMeasurePanel<Value extends string>(
	props: ComponentProps<typeof SegmentedMeasureOptions<Value>>,
) {
	return (
		<GlassMeasurePanel>
			<SegmentedMeasureOptions {...props} />
		</GlassMeasurePanel>
	);
}

const PAY_MEASURES = {
	annual: { median: "annualMedian", mean: "annualMean" },
	hourly: { median: "hourlyMedian", mean: "hourlyMean" },
} as const;
const PAY_STATISTICS = [
	["median", "Median"],
	["mean", "Mean"],
] as const;
const PAY_PERIODS = [
	["annual", "Annual"],
	["hourly", "Hourly"],
] as const;

function IncomeMeasurePanel({
	measure,
	onChange,
}: {
	measure: string;
	onChange: (measure: string) => void;
}) {
	const period = measure.startsWith("hourly") ? "hourly" : "annual";
	const statistic = measure === PAY_MEASURES[period].mean ? "mean" : "median";
	return (
		<GlassMeasurePanel>
			<SegmentedMeasureOptions
				label="Pay statistic"
				measure={statistic}
				measures={PAY_STATISTICS}
				onChange={(value) => onChange(PAY_MEASURES[period][value])}
			/>
			<SegmentedMeasureOptions
				label="Pay period"
				measure={period}
				measures={PAY_PERIODS}
				onChange={(value) => onChange(PAY_MEASURES[value][statistic])}
			/>
		</GlassMeasurePanel>
	);
}

const LIFE_EXPECTANCY_KINDS = [
	["le", "Life expectancy"],
	["hle", "Healthy life expectancy"],
] as const;

export function LifeExpectancyKindPanel({
	kind,
	onChange,
}: {
	kind: "le" | "hle";
	onChange: (kind: "le" | "hle") => void;
}) {
	return (
		<GlassSegmentedMeasurePanel
			measure={kind}
			measures={LIFE_EXPECTANCY_KINDS}
			onChange={onChange}
			vertical
		/>
	);
}

const ELECTION_METRICS = [
	["votes", "Votes"],
	["turnout", "Turnout"],
] as const;

export function ElectionMetricPanel({
	metric,
	onChange,
}: {
	metric: "votes" | "turnout";
	onChange: (metric: "votes" | "turnout") => void;
}) {
	return (
		<GlassSegmentedMeasurePanel
			measure={metric}
			measures={ELECTION_METRICS}
			onChange={onChange}
		/>
	);
}

/** The choice of measure for a declared dataset, from its declared measures. */
export function DeclaredMeasurePanel({
	measure,
	measures,
	onChange,
	groupPay = false,
}: {
	measure: string;
	measures: readonly { id: string; label: string }[];
	onChange: (measure: string) => void;
	groupPay?: boolean;
}) {
	if (groupPay)
		return <IncomeMeasurePanel measure={measure} onChange={onChange} />;
	return (
		<GlassSegmentedMeasurePanel
			measure={measure}
			measures={measures.map(({ id, label }) => [id, label] as const)}
			onChange={onChange}
			// A long list of choices reads better stacked.
			vertical={measures.length > 4}
		/>
	);
}
