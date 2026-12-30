"use client";

import { ChartCard } from "@/components/charts/ChartCard";
import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { useIsDark } from "@/lib/context/ThemeContext";
import { barsView, rampColor } from "@/lib/measures/bars";
import type { BarsCardConfig } from "@/lib/measures/barsConfig";
import { requestAreas } from "@/lib/measures/scope";
import type { MeasureValuesRequest } from "@/lib/measures/types";
import { useMeasureMembers } from "@/lib/measures/useMeasureMembers";
import { CompareTick } from "@/components/charts/CompareMarker";
import NoDataText from "@/components/charts/NoDataText";

/** Where the lowest value's bar ends, so that it does not look empty. */
const SHORTEST_BAR = 10;
const barEnd = (pct: number) => SHORTEST_BAR + pct * (1 - SHORTEST_BAR / 100);
/** Where on the ramp bars start, as its first shades are lost on the card. */
const PALEST_BAR = 30;
const barShade = (pct: number) => PALEST_BAR + pct * (1 - PALEST_BAR / 100);

type Props = Pick<BarsCardConfig, "dimension" | "bars" | "combine" | "ramp"> & {
	/** The measure and the geography it is read at, without dimensions or areas. */
	request: Omit<MeasureValuesRequest, "periods" | "areas" | "dimensions">;
	/** The areas the figures cover, or null until they are known. */
	scope: readonly string[] | null;
	/** The area hovered or selected; the whole scope when none is. */
	area: string | null;
	/** The clicked area while another is hovered. */
	compared?: string | null;
	digits: number;
	heading: string;
	title?: string;
	coverage?: string;
	estimateNote?: (hasData: boolean) => string | undefined;
	isActive: boolean;
	onClick: () => void;
};

/**
 * A card for any measure split by a dimension whose members are drawn as
 * bars on one scale. The scale runs from the lowest to the highest value of
 * any area in scope, so it follows the measure in use and the places the map
 * is filtered to.
 */
export function MeasureBarsCard({
	request,
	scope,
	area,
	compared = null,
	dimension,
	bars,
	combine,
	ramp,
	digits,
	heading,
	title,
	coverage,
	estimateNote,
	isActive,
	onClick,
}: Props) {
	const isDark = useIsDark();
	const chartsLoading = useChartsLoading();
	const state = useMeasureMembers(
		scope?.length ? { ...request, areas: requestAreas(scope) } : null,
		dimension,
		bars.map((bar) => bar.code),
	);
	const view =
		state.status === "ready"
			? barsView(state.payloads, area, { bars, combine })
			: null;
	const comparedView =
		state.status === "ready" && compared !== null
			? barsView(state.payloads, compared, { bars, combine })
			: null;
	const loading =
		state.status === "loading" || chartsLoading || scope === null;

	return (
		<ChartCard
			boundaries={request}
			coverage={coverage}
			heading={heading}
			estimateNote={estimateNote?.(view !== null)}
			headerClassName="mb-0"
			accent={view ? rampColor(ramp, view.meanPct).hex : null}
			isActive={isActive}
			minHeightClassName="min-h-[72px]"
			title={title}
			onClick={onClick}
		>
			{view ? (
				<div className="mt-1 space-y-0">
					{view.bars.map((bar, index) => {
						const { r, g, b } = rampColor(ramp, barShade(bar.pct));
						return (
							<div
								key={bar.key}
								className="flex items-center gap-1.5"
							>
								<span
									className={`text-[10px] w-3 ${isDark ? "text-gray-400" : "text-gray-500"}`}
								>
									{bar.label}
								</span>
								<div className="relative flex-1">
									<div
										className={`h-1.5 rounded-xs overflow-hidden ${isDark ? "bg-white/10" : "bg-gray-100"}`}
									>
										<div
											className="h-full rounded-xs"
											style={{
												width: `${barEnd(bar.pct)}%`,
												backgroundColor: `rgba(${r}, ${g}, ${b}, 0.85)`,
											}}
										/>
									</div>
									{comparedView && (
										<CompareTick
											position={barEnd(
												comparedView.bars[index]!.pct,
											)}
										/>
									)}
								</div>
								<span
									className={`text-[10px] font-semibold w-8 text-right ${isDark ? "text-gray-300" : "text-gray-600"}`}
								>
									{bar.value.toFixed(digits)}
								</span>
							</div>
						);
					})}
				</div>
			) : (
				<div className="flex-1 mt-1">
					{loading ? (
						<ChartContentPlaceholder className="h-full" />
					) : (
						<div
							className={`text-xs pt-0.5 text-center ${isDark ? "text-gray-400" : "text-gray-400/80"}`}
						>
							<NoDataText />
						</div>
					)}
				</div>
			)}
		</ChartCard>
	);
}
