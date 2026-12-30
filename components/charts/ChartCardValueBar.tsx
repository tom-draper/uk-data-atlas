"use client";

import type { ReactNode } from "react";
import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { useIsDark } from "@/lib/context/ThemeContext";
import { CompareTick } from "@/components/charts/CompareMarker";
import NoDataText from "@/components/charts/NoDataText";

interface ChartCardValueBarProps {
	hasData: boolean;
	value: ReactNode;
	unit?: ReactNode;
	barWidth: number;
	/** Where the clicked area sits on the bar, while another is hovered. */
	comparedWidth?: number;
	barColor?: string;
	valueColor?: string;
	secondary?: ReactNode;
	secondaryColor?: string;
	/** What to say in place of a value, where there is none. */
	emptyMessage?: string;
	/** Whether the value is still being read. */
	loading?: boolean;
}

export function ChartCardValueBar({
	hasData,
	value,
	unit,
	barWidth,
	comparedWidth,
	barColor,
	valueColor,
	secondary,
	secondaryColor,
	emptyMessage,
	loading = false,
}: ChartCardValueBarProps) {
	const chartsLoading = useChartsLoading();
	const isDark = useIsDark();

	if (!hasData) {
		return (
			<div className="flex-1 mt-1">
				{loading || (chartsLoading && !emptyMessage) ? (
					<ChartContentPlaceholder className="h-full" />
				) : (
					<div
						className={`text-xs pt-0.5 text-center ${isDark ? "text-gray-400" : "text-gray-400/80"}`}
					>
						{emptyMessage ?? <NoDataText />}
					</div>
				)}
			</div>
		);
	}

	return (
		<div className="flex-1 flex flex-col gap-1">
			<div className="flex items-baseline justify-between">
				<div className="leading-none">
					<span
						className="text-2xl font-bold leading-none"
						style={{ color: valueColor ?? barColor }}
					>
						{value}
					</span>
					{unit && (
						<span
							className={`text-[10px] font-normal leading-none ml-0.5 ${isDark ? "text-gray-400" : "text-gray-500"}`}
						>
							{unit}
						</span>
					)}
				</div>
				{secondary && (
					<span
						className={`text-[9px] ${isDark ? "text-gray-500" : "text-gray-400"}`}
						style={{ color: secondaryColor }}
					>
						{secondary}
					</span>
				)}
			</div>
			<div className="relative">
				<div
					className={`h-1.5 rounded-xs overflow-hidden ${isDark ? "bg-white/10" : "bg-black/8"}`}
				>
					{/* Scaled, not sized: a width transition relays out the whole
				    page every frame, while a transform stays on the compositor. */}
					<div
						className="h-full origin-left rounded-xs transition-transform duration-300"
						style={{
							transform: `scaleX(${barWidth / 100})`,
							backgroundColor: barColor,
						}}
					/>
				</div>
				{comparedWidth !== undefined && (
					<CompareTick position={comparedWidth} />
				)}
			</div>
		</div>
	);
}
