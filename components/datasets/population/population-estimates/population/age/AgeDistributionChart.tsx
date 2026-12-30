// components/population/age/AgeDistributionChart.tsx
import { AgeGroups } from "@/lib/types";
import { getAgeColor } from "@/lib/population/ageDistribution";
import AgeGroupBar from "./AgeGroupBar";
import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { useIsDark } from "@/lib/context/ThemeContext";
import { formatCount } from "@/lib/utils/formatCount";
import NoDataText from "@/components/charts/NoDataText";

interface AgeDistributionChartProps {
	counts: Uint32Array | number[];
	maxCount: number;
	total: number;
	ageGroups: AgeGroups;
	isActive: boolean;
	/** Why there is nothing to draw, in place of "No data available". */
	emptyMessage?: string;
	loading?: boolean;
	/** The clicked area's people at each age, while another is hovered. */
	compared?: { counts: Uint32Array | number[]; total: number } | null;
}

const AGE_GROUP_ORDER: Array<keyof AgeGroups> = [
	"0-17",
	"18-29",
	"30-44",
	"45-64",
	"65+",
];

// Helper to generate a dummy array for mapping (0-99)
const AGE_INDICES = Array.from({ length: 100 }, (_, i) => i);

function AgeDistributionChart({
	counts,
	maxCount,
	total,
	ageGroups,
	isActive,
	emptyMessage,
	loading = false,
	compared,
}: AgeDistributionChartProps) {
	const chartsLoading = useChartsLoading() || loading;
	const isDark = useIsDark();

	if (!total || maxCount === 0) {
		return (
			<div className="text-xs h-25 text-gray-400/80 text-center relative">
				{chartsLoading ? (
					<ChartContentPlaceholder className="size-full" />
				) : (
					<div className="h-full flex items-center justify-center">
						{emptyMessage ?? <NoDataText />}
					</div>
				)}
			</div>
		);
	}

	// Each age's share of its own area, drawn on the bars' scale, so areas of
	// different sizes compare by shape.
	const comparedLine = compared
		? AGE_INDICES.map((age) => {
				const share = (compared.counts[age] || 0) / compared.total;
				const height = Math.min(1, (share * total) / maxCount);
				return `${age + 0.5},${((1 - height) * 100).toFixed(2)}`;
			}).join(" ")
		: null;

	return (
		<div className="mx-1 -mt-4">
			<div className="relative">
				<div
					className="flex items-end h-26 overflow-x-hidden pt-4"
					style={{
						contain: "layout style paint",
					}}
					// Each bar's tooltip is written when the pointer reaches it,
					// not on every render: a hundred titles rewritten on each map
					// hover cost a hundred restyles.
					onPointerOver={(event) => {
						const bar = (
							event.target as Element
						).closest<HTMLElement>("[data-age]");
						if (!bar) return;
						const age = Number(bar.dataset.age);
						bar.title = `Age ${age}: ${formatCount(counts[age] || 0)}`;
					}}
				>
					{AGE_INDICES.map((age) => {
						const count = counts[age] || 0;
						const scale = maxCount > 0 ? count / maxCount : 0;

						// Skip rendering bars with no data to reduce DOM nodes
						if (count === 0) {
							return <div key={age} className="flex-1" />;
						}

						return (
							<div
								key={age}
								className="flex-1 hover:opacity-80 transition-opacity relative group"
								data-age={age}
								style={{
									height: "100%",
								}}
							>
								<div
									className="size-full origin-bottom"
									style={{
										backgroundColor: getAgeColor(age),
										// No forced GPU layer: a hundred of them cost
										// more to composite on each hover than the
										// bars cost to paint.
										transform: `scaleY(${scale})`,
										minHeight: scale > 0 ? "2px" : "0",
									}}
								/>
							</div>
						);
					})}
				</div>
				{comparedLine && (
					<svg
						aria-hidden
						data-compare-line=""
						className={`absolute inset-x-0 bottom-0 h-22 w-full pointer-events-none ${isDark ? "text-white/80" : "text-slate-900/60"}`}
						viewBox="0 0 100 100"
						preserveAspectRatio="none"
					>
						<polyline
							points={comparedLine}
							fill="none"
							stroke="currentColor"
							strokeWidth={1.25}
							strokeLinejoin="round"
							vectorEffect="non-scaling-stroke"
						/>
					</svg>
				)}
			</div>

			{/* Age axis labels */}
			<div className="flex justify-between text-[8px] text-gray-500 mt-1 -mb-1">
				<span>0</span>
				<span>25</span>
				<span>50</span>
				<span>75</span>
				<span>99</span>
			</div>

			{/* Age group bars - Collapsible container */}
			<div
				className={`space-y-1.5 overflow-hidden transition-all duration-300 ${isActive ? "mt-3" : ""}`}
				style={{
					maxHeight: isActive ? "104px" : "0px",
					opacity: isActive ? 1 : 0,
				}}
			>
				{/* Only render contents if active to save layout time on inactive charts */}
				{isActive &&
					AGE_GROUP_ORDER.map((ageGroup) => (
						<AgeGroupBar
							key={ageGroup}
							label={ageGroup}
							value={ageGroups[ageGroup]}
							total={total}
							color={getAgeColor(
								parseInt(ageGroup.split("-")[0]),
							)}
						/>
					))}
			</div>
		</div>
	);
}

export default AgeDistributionChart;
