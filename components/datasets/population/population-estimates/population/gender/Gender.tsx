import { formatDatasetCoverage } from "@/lib/datasets/coverage";
// components/population/gender/Gender.tsx
import {
	ActiveViz,
	AggregatedPopulationData,
	PopulationDataset,
	SelectedArea,
} from "@/lib/types";
import GenderBalanceByAgeChart from "./GenderBalanceByAgeChart";
import type { PopulationCodeResolver } from "@/lib/data/boundaries/codeMapper";
import { ChartCard } from "@/components/charts/ChartCard";
import { NationLabel } from "../NationLabel";
import { areaInYear } from "@/lib/areas/areaInYear";
import { formatCount } from "@/lib/utils/formatCount";
import { selectedPopulationRecord } from "@/lib/population/demographicData";
import {
	formatNationCoverage,
	nationAgesMessage,
	useNationPopulation,
} from "@/lib/population/useNationPopulation";

const MALE_COLOR = "#60a5fa"; // blue-400, matches chart bars
const FEMALE_COLOR = "#f472b6"; // pink-400, matches chart bars

interface GenderProps {
	dataset: PopulationDataset;
	aggregatedData: Record<number, AggregatedPopulationData> | null;
	selectedArea: SelectedArea | null;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	codeMapper?: PopulationCodeResolver;
	/** The place picked from Places, read where no area is selected. */
	location?: string | null;
}

// Cache for LAD gender aggregations (bounded to prevent unbounded memory growth)
const MAX_LAD_CACHE_ENTRIES = 50;
const genderCache = new Map<string, Map<number, any>>();

function Gender({
	dataset,
	aggregatedData,
	selectedArea,
	activeViz,
	setActiveViz,
	codeMapper,
	location,
}: GenderProps) {
	const isActive =
		activeViz.datasetId === dataset.id && activeViz.view === "gender";

	// An area in a nation the dataset leaves out is read from that nation's
	// own estimates, labelled with their year and publisher.
	const nation = useNationPopulation(
		dataset,
		selectedArea,
		codeMapper,
		location,
	);

	const datasetTotals = (() => {
		if (nation) return { totalMales: null, totalFemales: null };
		// Handle no area selected - use aggregated data
		if (selectedArea === null && aggregatedData) {
			const data = aggregatedData[dataset.year];
			if (!data) return { totalMales: null, totalFemales: null };
			return {
				totalMales: data.populationStats.males,
				totalFemales: data.populationStats.females,
			};
		}

		const converted = selectedPopulationRecord(dataset, selectedArea);
		if (converted && selectedArea?.type !== "ward") {
			let totalMales = 0;
			let totalFemales = 0;
			for (const value of Object.values(converted.males))
				totalMales += value;
			for (const value of Object.values(converted.females))
				totalFemales += value;
			return { totalMales, totalFemales };
		}

		// Handle Ward Selection
		if (selectedArea && selectedArea.type === "ward") {
			const found = areaInYear(
				codeMapper,
				selectedArea,
				dataset.boundaryYear,
				(code) => dataset.data[code] !== undefined,
			);
			const wardData =
				found?.status === "found"
					? dataset.data[found.code]
					: undefined;

			if (wardData) {
				// Use faster iteration than Object.values().reduce()
				let males = 0;
				let females = 0;

				const maleKeys = Object.keys(wardData.males);
				const femaleKeys = Object.keys(wardData.females);

				for (let i = 0; i < maleKeys.length; i++) {
					males += wardData.males[maleKeys[i]];
				}

				for (let i = 0; i < femaleKeys.length; i++) {
					females += wardData.females[femaleKeys[i]];
				}

				return { totalMales: males, totalFemales: females };
			}

			return { totalMales: 0, totalFemales: 0 };
		}

		// Handle Local Authority Selection
		if (
			selectedArea &&
			selectedArea.type === "localAuthority" &&
			codeMapper?.getWardsForLad
		) {
			const ladCode = selectedArea.code;
			const cacheKey = `lad-${ladCode}`;

			if (!genderCache.has(cacheKey)) {
				if (genderCache.size >= MAX_LAD_CACHE_ENTRIES) {
					genderCache.delete(genderCache.keys().next().value!);
				}
				genderCache.set(cacheKey, new Map());
			}
			const yearCache = genderCache.get(cacheKey)!;

			if (yearCache.has(dataset.year)) {
				return yearCache.get(dataset.year);
			}

			// Get all wards in this LAD
			const wardCodes = codeMapper.getWardsForLad(ladCode, 2024);

			if (wardCodes.length === 0) {
				const emptyResult = { totalMales: 0, totalFemales: 0 };
				yearCache.set(dataset.year, emptyResult);
				return emptyResult;
			}

			let aggregatedMales = 0;
			let aggregatedFemales = 0;

			for (const wardCode of wardCodes) {
				let wardData = dataset.data?.[wardCode];

				// Try to map to the dataset's year if ward code doesn't exist
				if (!wardData && codeMapper?.getCodeForYear) {
					const mappedCode = codeMapper.getCodeForYear(
						"ward",
						wardCode,
						dataset.boundaryYear,
					);
					if (mappedCode) {
						wardData = dataset.data[mappedCode];
					}
				}

				if (wardData) {
					// Sum males
					const maleKeys = Object.keys(wardData.males);
					for (let i = 0; i < maleKeys.length; i++) {
						aggregatedMales += wardData.males[maleKeys[i]];
					}

					// Sum females
					const femaleKeys = Object.keys(wardData.females);
					for (let i = 0; i < femaleKeys.length; i++) {
						aggregatedFemales += wardData.females[femaleKeys[i]];
					}
				}
			}

			const result = {
				totalMales: aggregatedMales,
				totalFemales: aggregatedFemales,
			};

			// Cache the result
			yearCache.set(dataset.year, result);
			return result;
		}

		// Handle Constituency Selection
		if (
			selectedArea &&
			selectedArea.type === "constituency" &&
			codeMapper?.getWardsForConstituency
		) {
			const wardCodes = codeMapper.getWardsForConstituency(
				selectedArea.code,
				dataset.boundaryYear,
			);

			let aggregatedMales = 0;
			let aggregatedFemales = 0;

			for (const wardCode of wardCodes) {
				let wardData = dataset.data?.[wardCode];
				if (!wardData && codeMapper?.getCodeForYear) {
					const mapped = codeMapper.getCodeForYear(
						"ward",
						wardCode,
						dataset.boundaryYear,
					);
					if (mapped) wardData = dataset.data[mapped];
				}
				if (wardData) {
					for (const v of Object.values(wardData.males))
						aggregatedMales += v;
					for (const v of Object.values(wardData.females))
						aggregatedFemales += v;
				}
			}

			return {
				totalMales: aggregatedMales,
				totalFemales: aggregatedFemales,
			};
		}

		// Unsupported area type or missing data
		return { totalMales: 0, totalFemales: 0 };
	})();
	const { totalMales, totalFemales } = nation
		? {
				totalMales: nation.population?.males ?? null,
				totalFemales: nation.population?.females ?? null,
			}
		: datasetTotals;

	const total = (totalMales ?? 0) + (totalFemales ?? 0);
	const hasData = total > 0;

	const accentColor = !hasData
		? null
		: (totalMales ?? 0) >= (totalFemales ?? 0)
			? MALE_COLOR
			: FEMALE_COLOR;
	return (
		<ChartCard
			boundaries={nation ? nation.target : dataset}
			coverage={
				nation
					? formatNationCoverage(
							nation,
							formatDatasetCoverage(dataset),
							dataset.year,
						)
					: formatDatasetCoverage(dataset)
			}
			heading={`Gender [${nation ? (nation.population?.period ?? nation.nation) : dataset.year}]`}
			// As tall without its figures as with them.
			headerClassName="mb-1.5 min-h-6"
			headerEnd={
				hasData && (
					<span className="text-[10px] text-gray-600 mr-1">
						{nation && <NationLabel nation={nation} />}
						<span className="text-blue-600">
							{formatCount(totalMales)}
						</span>{" "}
						<span className="text-gray-500">/</span>{" "}
						<span className="text-pink-600">
							{formatCount(totalFemales)}
						</span>
						<span className="ml-2 text-gray-500">
							{(totalMales / (totalMales + totalFemales)).toFixed(
								4,
							)}
						</span>
					</span>
				)
			}
			accent={accentColor}
			isActive={isActive}
			title={
				nation
					? nation.source || undefined
					: "Office for National Statistics. Ward population estimates, mid-2022, England and Wales. ons.gov.uk"
			}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					view: "gender",
					datasetType: dataset.type,
					datasetYear: dataset.year,
				})
			}
		>
			<GenderBalanceByAgeChart
				dataset={dataset}
				aggregatedData={aggregatedData}
				selectedArea={selectedArea}
				codeMapper={codeMapper}
				{...(nation
					? {
							ages: nation.population?.ages ?? null,
							emptyMessage: nationAgesMessage(nation),
							loading: nation.status === "loading",
						}
					: {})}
			/>
		</ChartCard>
	);
}

export default Gender;
