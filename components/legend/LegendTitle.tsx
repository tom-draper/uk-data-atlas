"use client";

import { CompareLabel } from "@components/charts/CompareMarker";
import type { MapTitle } from "@/lib/datasets/mapReading";

/** Names what the map shows and, once an area is clicked, its own figure. */
export function LegendTitle({
	title,
	area,
	isDark,
}: {
	title: MapTitle;
	area: { name: string; text: string } | null;
	isDark: boolean;
}) {
	return (
		<div
			data-legend-title=""
			className="flex w-min min-w-24 max-w-36 flex-col items-end gap-0.5 px-1 pt-0.5 pb-1.5 ml-auto text-right"
		>
			<span className="text-[11px] font-semibold leading-tight">
				{title.name}
			</span>
			<span
				className={`text-[10px] leading-tight ${isDark ? "text-gray-400" : "text-slate-500"}`}
			>
				{title.period}
			</span>
			{area && (
				<span className="mt-1 flex max-w-full flex-col items-end gap-0.5">
					<CompareLabel className="max-w-full">
						{area.name}
					</CompareLabel>
					<span className="text-[11px] font-semibold leading-tight tabular-nums">
						{area.text}
					</span>
				</span>
			)}
		</div>
	);
}
