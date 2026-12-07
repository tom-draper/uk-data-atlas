// components/population/gender/GenderBalanceByAgeChart.tsx
import { useRef } from "react";
import type { PopulationCodeResolver } from "@/lib/data/boundaries/codeMapper";
import {
	AggregatedPopulationData,
	PopulationDataset,
	SelectedArea,
} from "@/lib/types";
import {
	getAreaCachedValue,
	getLadCachedValue,
	populationAreaMappingsAvailable,
	resolvePopulationAreaWards,
	selectedPopulationRecord,
} from "@/lib/population/demographicData";
import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { formatCount } from "@/lib/utils/formatCount";
import NoDataText from "@/components/charts/NoDataText";

export interface GenderBalanceByAgeChartProps {
	dataset: PopulationDataset;
	aggregatedData: Record<number, AggregatedPopulationData> | null;
	selectedArea: SelectedArea | null;
	codeMapper?: PopulationCodeResolver;
	/** Males and females at each age, read elsewhere; replaces the dataset. */
	ages?: Array<{ males: number; females: number }> | null;
	/** Why there is nothing to draw, in place of "No data available". */
	emptyMessage?: string;
	loading?: boolean;
}

// Pre-create age indices and string keys (constants)
const AGE_INDICES = Array.from({ length: 91 }, (_, i) => i);
const AGE_STRING_KEYS = Array.from({ length: 91 }, (_, i) => String(i));

const genderBalanceCache = new Map<string, Map<number, any>>();

function GenderBalanceByAgeChart({
	dataset,
	aggregatedData,
	selectedArea,
	codeMapper,
	ages,
	emptyMessage,
	loading = false,
}: GenderBalanceByAgeChartProps) {
	const chartsLoading = useChartsLoading() || loading;
	const mappingGeneration = codeMapper?.getMappingGeneration() ?? 0;
	// Refs for direct DOM manipulation (avoids re-renders on hover)
	const tooltipRef = useRef<HTMLDivElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);

	const { ageData, percentages } = (() => {
		if (ages !== undefined) {
			const data = ages ?? [];
			return {
				ageData: data,
				percentages: data.map(({ males, females }) =>
					males + females > 0
						? (males / (males + females)) * 100
						: 50,
				),
			};
		}

		// Handle no area selected - use aggregated data
		if (selectedArea === null && aggregatedData) {
			const yearlyData = aggregatedData[dataset.year];
			if (!yearlyData) return { ageData: [], percentages: [] };
			const data =
				yearlyData.medianAge !== 0 ? yearlyData.genderAgeData : [];

			// Pre-calculate percentages
			const pct = data.map(
				({ males, females }: { males: number; females: number }) => {
					const total = males + females;
					return total > 0 ? (males / total) * 100 : 50;
				},
			);

			return { ageData: data, percentages: pct };
		}

		const converted = selectedPopulationRecord(dataset, selectedArea);
		if (converted && selectedArea?.type !== "ward") {
			const data = AGE_INDICES.map((age) => ({
				age,
				males: converted.males[String(age)] ?? 0,
				females: converted.females[String(age)] ?? 0,
			}));
			return {
				ageData: data,
				percentages: data.map(({ males, females }) =>
					males + females > 0
						? (males / (males + females)) * 100
						: 50,
				),
			};
		}

		// Handle Ward Selection
		if (selectedArea && selectedArea.type === "ward") {
			const wardData = resolvePopulationAreaWards(
				dataset,
				selectedArea,
				codeMapper,
			)?.[0]?.data;

			if (wardData) {
				const { males, females } = wardData;
				const data: Array<{
					age: number;
					males: number;
					females: number;
				}> = new Array(91);
				const pct: number[] = new Array(91);

				// Single loop: build data AND calculate percentages
				for (let age = 0; age < 91; age++) {
					const ageStr = AGE_STRING_KEYS[age];
					const m = males[ageStr] || 0;
					const f = females[ageStr] || 0;
					const total = m + f;

					data[age] = { age, males: m, females: f };
					pct[age] = total > 0 ? (m / total) * 100 : 50;
				}

				return { ageData: data, percentages: pct };
			}

			return { ageData: [], percentages: [] };
		}

		// Handle Local Authority Selection
		if (
			selectedArea &&
			selectedArea.type === "localAuthority" &&
			populationAreaMappingsAvailable(selectedArea, codeMapper)
		) {
			return getLadCachedValue(
				genderBalanceCache,
				selectedArea.code,
				dataset.year,
				dataset,
				mappingGeneration,
				() => {
					const wardRecords = resolvePopulationAreaWards(
						dataset,
						selectedArea,
						codeMapper,
					);

					if (!wardRecords?.length)
						return { ageData: [], percentages: [] };

					const aggregatedMales = new Array(91).fill(0);
					const aggregatedFemales = new Array(91).fill(0);

					for (const { data: wardData } of wardRecords) {
						if (wardData) {
							for (let age = 0; age < 91; age++) {
								const ageStr = AGE_STRING_KEYS[age];
								aggregatedMales[age] +=
									wardData.males[ageStr] || 0;
								aggregatedFemales[age] +=
									wardData.females[ageStr] || 0;
							}
						}
					}

					const data: Array<{
						age: number;
						males: number;
						females: number;
					}> = new Array(91);
					const pct: number[] = new Array(91);
					for (let age = 0; age < 91; age++) {
						const m = aggregatedMales[age];
						const f = aggregatedFemales[age];
						data[age] = { age, males: m, females: f };
						pct[age] = m + f > 0 ? (m / (m + f)) * 100 : 50;
					}

					return { ageData: data, percentages: pct };
				},
			);
		}

		// Mapping generation changes when the async constituency lookup is ready,
		// so this cache cannot retain an early empty result.
		if (
			selectedArea &&
			selectedArea.type === "constituency" &&
			populationAreaMappingsAvailable(selectedArea, codeMapper)
		) {
			return getAreaCachedValue(
				genderBalanceCache,
				`constituency-${selectedArea.code}`,
				dataset.year,
				dataset,
				mappingGeneration,
				() => {
					const wardRecords = resolvePopulationAreaWards(
						dataset,
						selectedArea,
						codeMapper,
					);

					if (!wardRecords?.length)
						return { ageData: [], percentages: [] };

					const aggregatedMales = new Array(91).fill(0);
					const aggregatedFemales = new Array(91).fill(0);

					for (const { data: wardData } of wardRecords) {
						if (wardData) {
							for (let age = 0; age < 91; age++) {
								const ageStr = AGE_STRING_KEYS[age];
								aggregatedMales[age] +=
									wardData.males[ageStr] || 0;
								aggregatedFemales[age] +=
									wardData.females[ageStr] || 0;
							}
						}
					}

					const data: Array<{
						age: number;
						males: number;
						females: number;
					}> = new Array(91);
					const pct: number[] = new Array(91);
					for (let age = 0; age < 91; age++) {
						const m = aggregatedMales[age];
						const f = aggregatedFemales[age];
						data[age] = { age, males: m, females: f };
						pct[age] = m + f > 0 ? (m / (m + f)) * 100 : 50;
					}

					return { ageData: data, percentages: pct };
				},
			);
		}

		// Unsupported area type or missing data
		return { ageData: [], percentages: [] };
	})();

	const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
		const tooltip = tooltipRef.current;
		if (!tooltip || !containerRef.current) return;

		// Find which age row we are hovering over using event delegation
		// (The target will be one of the bars, closest gets the row wrapper)
		const row = (e.target as HTMLElement).closest("[data-age]");

		if (row && row instanceof HTMLElement) {
			const age = parseInt(row.dataset.age || "0", 10);
			const data = ageData[age];

			if (data) {
				const { males, females } = data;
				const malePct = percentages[age];

				// Direct DOM update - extremely fast, no React overhead
				tooltip.innerHTML = `
            Age ${age}: ${formatCount(males)}M / ${formatCount(females)}F 
            <span class="opacity-75">(${malePct.toFixed(1)}% male)</span>
          `;

				// Position the tooltip near the row
				// We use fixed positioning or calculation based on container
				const containerRect =
					containerRef.current.getBoundingClientRect();
				const rowRect = row.getBoundingClientRect();

				// Center tooltip horizontally relative to container
				tooltip.style.left = "50%";
				tooltip.style.transform = "translateX(-50%)";

				// Position above the current row
				const topOffset = rowRect.top - containerRect.top - 8; // 8px buffer
				tooltip.style.top = `${topOffset}px`;

				tooltip.style.opacity = "1";
			}
		} else {
			tooltip.style.opacity = "0";
		}
	};

	const handleMouseLeave = () => {
		if (tooltipRef.current) {
			tooltipRef.current.style.opacity = "0";
		}
	};

	if (ageData.length === 0) {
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

	return (
		<div className="h-25 px-0.5 overflow-hidden relative z-10">
			<div className="relative rounded" ref={containerRef}>
				{/* Shared Tooltip - Rendered ONCE, updated via Ref */}
				<div
					ref={tooltipRef}
					className="absolute pointer-events-none bg-gray-800 text-white text-[8px] rounded px-1.5 py-0.5 whitespace-nowrap z-20 transition-opacity duration-75"
					style={{ opacity: 0, top: 0, left: 0 }}
				/>

				{/* Center line - using transform for GPU */}
				<div
					className="absolute top-0 bottom-0 w-px bg-gray-300 z-10 translate-x-1/2 left-1/2 pointer-events-none"
					style={{ marginLeft: "-1px" }}
				/>

				{/* Stack of age rows - Optimized Render Loop */}
				<div
					className="relative will-change-contents rounded-sm overflow-hidden"
					onMouseMove={handleMouseMove}
					onMouseLeave={handleMouseLeave}
				>
					{AGE_INDICES.map((age) => {
						const data = ageData[age];
						if (!data) return null;

						const { males, females } = data;
						const total = males + females;

						if (total === 0) {
							return <div key={age} className="h-px" />;
						}

						const malePercentage = percentages[age];
						const femalePercentage = 100 - malePercentage;

						return (
							<div
								key={age}
								data-age={age}
								className="flex h-px relative hover:bg-gray-100/10" // Added faint hover effect
							>
								{/* Males (left) */}
								<div
									className="bg-blue-400 pointer-events-none" // prevent target interference
									style={{ width: `${malePercentage}%` }}
								/>

								{/* Females (right) */}
								<div
									className="bg-pink-400 pointer-events-none" // prevent target interference
									style={{ width: `${femalePercentage}%` }}
								/>
							</div>
						);
					})}
				</div>
			</div>

			<div className="flex justify-center text-[8px] leading-none text-gray-500 mt-[1px]">
				<span>90</span>
			</div>
		</div>
	);
}

export default GenderBalanceByAgeChart;
