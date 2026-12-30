import { formatDatasetCoverage } from "@/lib/datasets/coverage";
// components/population/age/AgeDistribution.tsx
import {
	ActiveViz,
	AgeGroups,
	AggregatedPopulationData,
	PopulationDataset,
	SelectedArea,
} from "@/lib/types";
import AgeDistributionChart from "./AgeDistributionChart";
import type { PopulationCodeResolver } from "@/lib/data/boundaries/codeMapper";
import { ChartCard } from "@/components/charts/ChartCard";
import { NationLabel } from "../NationLabel";
import {
	getAreaCachedValue,
	getLadCachedValue,
	populationAreaMappingsAvailable,
	resolvePopulationAreaWards,
	selectedPopulationRecord,
} from "@/lib/population/demographicData";
import { getAgeColor } from "@/lib/population/ageDistribution";
import {
	formatNationCoverage,
	nationAgesMessage,
	useNationPopulation,
} from "@/lib/population/useNationPopulation";

interface AgeDistributionProps {
	dataset: PopulationDataset;
	aggregatedData: Record<number, AggregatedPopulationData> | null;
	selectedArea: SelectedArea | null;
	comparedArea?: SelectedArea | null;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	codeMapper?: PopulationCodeResolver;
	/** The place picked from Places, read where no area is selected. */
	location?: string | null;
}

// Pre-calculate age group boundaries (constant)
const AGE_BOUNDARIES = [
	{ max: 17, key: "0-17" as keyof AgeGroups },
	{ max: 29, key: "18-29" as keyof AgeGroups },
	{ max: 44, key: "30-44" as keyof AgeGroups },
	{ max: 64, key: "45-64" as keyof AgeGroups },
	{ max: Infinity, key: "65+" as keyof AgeGroups },
];

// Precomputed lookup tables — avoids i.toString() and boundary search in hot loops
const AGE_STRING_KEYS: string[] = Array.from({ length: 100 }, (_, i) =>
	String(i),
);
const AGE_GROUP_KEYS: (keyof AgeGroups)[] = Array.from(
	{ length: 100 },
	(_, i) => {
		for (let b = 0; b < AGE_BOUNDARIES.length; b++) {
			if (i <= AGE_BOUNDARIES[b].max) return AGE_BOUNDARIES[b].key;
		}
		return "65+";
	},
);

// Pre-calculate decay weights (constant)
const DECAY_RATE = 0.15;
const DECAY_WEIGHTS = new Array(10);
let totalWeight = 0;
for (let i = 0; i < 10; i++) {
	DECAY_WEIGHTS[i] = Math.exp(-DECAY_RATE * i);
	totalWeight += DECAY_WEIGHTS[i];
}
const NORMALIZED_WEIGHTS = DECAY_WEIGHTS.map((w) => w / totalWeight);

const ageDistributionCache = new Map<string, Map<number, any>>();

const EMPTY_AGE_GROUPS: AgeGroups = {
	"0-17": 0,
	"18-29": 0,
	"30-44": 0,
	"45-64": 0,
	"65+": 0,
};

/**
 * The card's figures from people at each single year of age, the last being
 * 90 and over, spread over 90 to 99 as the dataset's own oldest band is.
 */
const statsFromAges = (byAge: readonly number[]) => {
	const counts = new Uint32Array(100);
	for (let i = 0; i < 90; i++) counts[i] = byAge[i] ?? 0;
	const age90Plus = byAge[90] ?? 0;
	for (let i = 90; i < 100; i++)
		counts[i] = Math.round(age90Plus * NORMALIZED_WEIGHTS[i - 90]);
	let total = 0;
	let maxCount = 0;
	for (let i = 0; i < 100; i++) {
		total += counts[i];
		if (counts[i] > maxCount) maxCount = counts[i];
	}
	const ageGroups: AgeGroups = { ...EMPTY_AGE_GROUPS };
	let cumulative = 0;
	let medianAge: number | null = null;
	for (let i = 0; i < 100; i++) {
		ageGroups[AGE_GROUP_KEYS[i]] += counts[i];
		cumulative += counts[i];
		if (medianAge === null && cumulative >= total / 2) medianAge = i;
	}
	return { medianAge: medianAge ?? 0, ageGroups, total, counts, maxCount };
};

function AgeDistribution({
	dataset,
	aggregatedData,
	selectedArea,
	comparedArea,
	activeViz,
	setActiveViz,
	codeMapper,
	location,
}: AgeDistributionProps) {
	const isActive =
		activeViz.datasetId === dataset.id && activeViz.view === "age";
	const mappingGeneration = codeMapper?.getMappingGeneration() ?? 0;

	// An area in a nation the dataset leaves out is read from that nation's
	// own estimates, labelled with their year and publisher.
	const nation = useNationPopulation(
		dataset,
		selectedArea,
		codeMapper,
		location,
	);
	const nationAges = nation?.population?.ages;

	const statsOf = (selectedArea: SelectedArea | null) => {
		let max = 0;

		//  Handle Aggregated Data Case (no area selected)
		if (selectedArea === null && aggregatedData) {
			const data = aggregatedData[dataset.year];
			if (!data)
				return {
					medianAge: null,
					ageGroups: [],
					total: 0,
					counts: new Uint32Array(100),
					maxCount: 0,
				};
			const counts = new Uint32Array(100);

			if (data.ages) {
				for (let i = 0; i < data.ages.length; i++) {
					const item = data.ages[i];
					if (item.age < 100) {
						counts[item.age] = item.count;
						if (item.count > max) max = item.count;
					}
				}
			}

			return {
				medianAge: data.medianAge ?? 0,
				ageGroups:
					data.populationStats.ageGroups.total ?? EMPTY_AGE_GROUPS,
				total: data.populationStats.total ?? 0,
				counts: counts,
				maxCount: max,
			};
		}

		const converted = selectedPopulationRecord(dataset, selectedArea);
		if (converted && selectedArea?.type !== "ward")
			return statsFromAges(
				Array.from(
					{ length: 91 },
					(_, age) => converted.total[String(age)] ?? 0,
				),
			);

		// Handle Ward Selection
		if (selectedArea && selectedArea.type === "ward") {
			const wardData = resolvePopulationAreaWards(
				dataset,
				selectedArea,
				codeMapper,
			)?.[0]?.data;

			if (!wardData) {
				return {
					medianAge: 0,
					ageGroups: EMPTY_AGE_GROUPS,
					total: 0,
					counts: new Uint32Array(100),
					maxCount: 0,
				};
			}

			const agesCountTotal = wardData.total;

			// OPTIMIZATION: Use Typed Array for speed
			const counts = new Uint32Array(100);
			let totalPopulation = 0;
			let max = 0;

			// Build ages 0-89
			for (let i = 0; i < 90; i++) {
				const count = agesCountTotal[AGE_STRING_KEYS[i]] || 0;
				counts[i] = count;
				totalPopulation += count;
				if (count > max) max = count;
			}

			// Apply 90+ smoothing
			const age90Plus = agesCountTotal["90"] || 0;
			for (let i = 90; i < 100; i++) {
				const count = Math.round(
					age90Plus * NORMALIZED_WEIGHTS[i - 90],
				);
				counts[i] = count;
				totalPopulation += count;
				if (count > max) max = count;
			}

			// Compute median age
			let cumulative = 0;
			const halfPopulation = totalPopulation / 2;
			let median = 0;

			// Fill grouped buckets
			const currentAgeGroups: AgeGroups = { ...EMPTY_AGE_GROUPS };

			let medianFound = false;
			for (let i = 0; i < 100; i++) {
				const count = counts[i];

				// Grouping logic
				const key = AGE_GROUP_KEYS[i];
				currentAgeGroups[key] += count;

				// Median logic (integrated into single loop)
				if (!medianFound) {
					cumulative += count;
					if (cumulative >= halfPopulation) {
						median = i;
						medianFound = true;
					}
				}
			}

			return {
				medianAge: median,
				ageGroups: currentAgeGroups,
				total: totalPopulation,
				counts: counts,
				maxCount: max,
			};
		}

		// Handle Local Authority Selection
		if (
			selectedArea &&
			selectedArea.type === "localAuthority" &&
			populationAreaMappingsAvailable(selectedArea, codeMapper)
		) {
			return getLadCachedValue(
				ageDistributionCache,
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

					if (!wardRecords?.length) {
						return {
							medianAge: 0,
							ageGroups: EMPTY_AGE_GROUPS,
							total: 0,
							counts: new Uint32Array(100),
							maxCount: 0,
						};
					}

					// Aggregate age counts across all wards
					const aggregatedCounts = new Uint32Array(100);
					for (const { data: wardData } of wardRecords) {
						if (wardData.total) {
							for (let i = 0; i < 90; i++) {
								aggregatedCounts[i] +=
									wardData.total[AGE_STRING_KEYS[i]] || 0;
							}
							const age90Plus = wardData.total["90"] || 0;
							for (let i = 90; i < 100; i++) {
								aggregatedCounts[i] += Math.round(
									age90Plus * NORMALIZED_WEIGHTS[i - 90],
								);
							}
						}
					}

					let totalPopulation = 0;
					let max = 0;
					for (let i = 0; i < 100; i++) {
						totalPopulation += aggregatedCounts[i];
						if (aggregatedCounts[i] > max)
							max = aggregatedCounts[i];
					}

					let cumulative = 0;
					const halfPopulation = totalPopulation / 2;
					let median = 0;
					let medianFound = false;
					const currentAgeGroups: AgeGroups = { ...EMPTY_AGE_GROUPS };
					for (let i = 0; i < 100; i++) {
						const count = aggregatedCounts[i];
						currentAgeGroups[AGE_GROUP_KEYS[i]] += count;
						if (!medianFound) {
							cumulative += count;
							if (cumulative >= halfPopulation) {
								median = i;
								medianFound = true;
							}
						}
					}

					return {
						medianAge: median,
						ageGroups: currentAgeGroups,
						total: totalPopulation,
						counts: aggregatedCounts,
						maxCount: max,
					};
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
				ageDistributionCache,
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

					if (!wardRecords?.length) {
						return {
							medianAge: 0,
							ageGroups: EMPTY_AGE_GROUPS,
							total: 0,
							counts: new Uint32Array(100),
							maxCount: 0,
						};
					}

					const aggregatedCounts = new Uint32Array(100);
					for (const { data: wardData } of wardRecords) {
						if (wardData.total) {
							for (let i = 0; i < 90; i++) {
								aggregatedCounts[i] +=
									wardData.total[AGE_STRING_KEYS[i]] || 0;
							}
							const age90Plus = wardData.total["90"] || 0;
							for (let i = 90; i < 100; i++) {
								aggregatedCounts[i] += Math.round(
									age90Plus * NORMALIZED_WEIGHTS[i - 90],
								);
							}
						}
					}

					let totalPopulation = 0;
					let max = 0;
					for (let i = 0; i < 100; i++) {
						totalPopulation += aggregatedCounts[i];
						if (aggregatedCounts[i] > max)
							max = aggregatedCounts[i];
					}

					let cumulative = 0;
					const halfPopulation = totalPopulation / 2;
					let median = 0;
					let medianFound = false;
					const currentAgeGroups: AgeGroups = { ...EMPTY_AGE_GROUPS };
					for (let i = 0; i < 100; i++) {
						const count = aggregatedCounts[i];
						currentAgeGroups[AGE_GROUP_KEYS[i]] += count;
						if (!medianFound) {
							cumulative += count;
							if (cumulative >= halfPopulation) {
								median = i;
								medianFound = true;
							}
						}
					}

					return {
						medianAge: median,
						ageGroups: currentAgeGroups,
						total: totalPopulation,
						counts: aggregatedCounts,
						maxCount: max,
					};
				},
			);
		}

		// Handle Missing Data or unsupported area types
		return {
			medianAge: 0,
			ageGroups: EMPTY_AGE_GROUPS,
			total: 0,
			counts: new Uint32Array(100),
			maxCount: 0,
		};
	};
	const { medianAge, ageGroups, total, counts, maxCount } = nation
		? statsFromAges(
				nationAges?.map(({ males, females }) => males + females) ?? [],
			)
		: statsOf(selectedArea);
	const compared = comparedArea && !nation ? statsOf(comparedArea) : null;

	const accentColor = (() => {
		if (!total || Array.isArray(ageGroups)) return null;
		const entries = Object.entries(ageGroups) as [string, number][];
		if (entries.length === 0) return null;
		const largestKey = entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
		return getAgeColor(parseInt(largestKey.split("-")[0]));
	})();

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
			heading={`Age Distribution [${nation ? (nation.population?.period ?? nation.nation) : dataset.year}]`}
			// As tall without its figures as with them.
			headerClassName="mb-1.5 min-h-6"
			headerEnd={
				medianAge > 0 && (
					<span className="text-[10px] text-gray-500 mr-1">
						{nation && <NationLabel nation={nation} />}
						Median: {medianAge}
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
					view: "age",
					datasetType: dataset.type,
					datasetYear: dataset.year,
				})
			}
		>
			{/* Pass primitive props to ensure reference stability and speed */}
			<AgeDistributionChart
				counts={counts}
				maxCount={maxCount}
				total={total}
				ageGroups={ageGroups}
				isActive={isActive}
				compared={compared?.total ? compared : null}
				{...(nation
					? {
							emptyMessage: nationAgesMessage(nation),
							loading: nation.status === "loading",
						}
					: {})}
			/>
		</ChartCard>
	);
}

export default AgeDistribution;
