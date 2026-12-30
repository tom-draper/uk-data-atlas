"use client";

import { useIsDark } from "@/lib/context/ThemeContext";

type MeasureOption<Value extends string> = readonly [Value, string];

function SegmentedMeasure<Value extends string>({
	measure,
	measures,
	onChange,
	label,
}: {
	measure: Value;
	measures: readonly MeasureOption<Value>[];
	onChange: (measure: Value) => void;
	label: string;
}) {
	const isDark = useIsDark();
	return (
		<div
			role="group"
			aria-label={label}
			className={`flex w-fit flex-wrap rounded-lg p-0.5 text-xs ${isDark ? "bg-white/8" : "bg-slate-900/7"}`}
		>
			{measures.map(([value, text]) => {
				const isSelected = measure === value;
				return (
					<button
						type="button"
						key={value}
						aria-pressed={isSelected}
						onClick={() => onChange(value)}
						className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
							isSelected
								? isDark
									? "bg-white/18 text-gray-100"
									: "bg-white text-gray-800 shadow-xs"
								: isDark
									? "text-gray-400 hover:text-gray-200"
									: "text-slate-600 hover:text-gray-800"
						}`}
					>
						{text}
					</button>
				);
			})}
		</div>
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

function PayMeasures({
	measure,
	onChange,
}: {
	measure: string;
	onChange: (measure: string) => void;
}) {
	const period = measure.startsWith("hourly") ? "hourly" : "annual";
	const statistic = measure === PAY_MEASURES[period].mean ? "mean" : "median";
	return (
		<>
			<SegmentedMeasure
				label="Pay statistic"
				measure={statistic}
				measures={PAY_STATISTICS}
				onChange={(value) => onChange(PAY_MEASURES[period][value])}
			/>
			<SegmentedMeasure
				label="Pay period"
				measure={period}
				measures={PAY_PERIODS}
				onChange={(value) => onChange(PAY_MEASURES[value][statistic])}
			/>
		</>
	);
}

const LIFE_EXPECTANCY_KINDS = [
	["le", "All years"],
	["hle", "Healthy years"],
] as const;

export function LifeExpectancyKind({
	kind,
	onChange,
}: {
	kind: "le" | "hle";
	onChange: (kind: "le" | "hle") => void;
}) {
	return (
		<SegmentedMeasure
			label="Life expectancy"
			measure={kind}
			measures={LIFE_EXPECTANCY_KINDS}
			onChange={onChange}
		/>
	);
}

const ELECTION_METRICS = [
	["votes", "Votes"],
	["turnout", "Turnout"],
] as const;

export function ElectionMetric({
	metric,
	onChange,
}: {
	metric: "votes" | "turnout";
	onChange: (metric: "votes" | "turnout") => void;
}) {
	return (
		<SegmentedMeasure
			label="Election figure"
			measure={metric}
			measures={ELECTION_METRICS}
			onChange={onChange}
		/>
	);
}

/** The choice of measure for a declared dataset, from its declared measures. */
export function DeclaredMeasure({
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
	if (groupPay) return <PayMeasures measure={measure} onChange={onChange} />;
	return (
		<SegmentedMeasure
			label="Measure"
			measure={measure}
			measures={measures.map(({ id, label }) => [id, label] as const)}
			onChange={onChange}
		/>
	);
}
