/** The two editions held, each on the LSOAs it was published for. */
export const EDITIONS = {
	"2015": {
		file: "File_7_ID_2015_All_ranks__deciles_and_scores_for_the_Indices_of_Deprivation__and_population_denominators.csv",
		lsoa: { code: "LSOA code (2011)", name: "LSOA name (2011)" },
		lad: {
			code: "Local Authority District code (2013)",
			name: "Local Authority District name (2013)",
			parent: "ladCode2013",
		},
		population: "Total population: mid 2012 (excluding prisoners)",
		areas: 32844,
		boundaryYear: 2011,
		source: "Ministry of Housing, Communities & Local Government. English Indices of Deprivation 2015.",
	},
	"2025": {
		file: "File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv",
		lsoa: { code: "LSOA code (2021)", name: "LSOA name (2021)" },
		lad: {
			code: "Local Authority District code (2024)",
			name: "Local Authority District name (2024)",
			parent: "ladCode",
		},
		population: "Total population: mid 2022",
		areas: 33755,
		boundaryYear: 2021,
		source: "Ministry of Housing, Communities & Local Government. English Indices of Deprivation 2025.",
	},
} as const;

export type Edition = keyof typeof EDITIONS;
