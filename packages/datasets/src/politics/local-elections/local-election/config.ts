// lib/data/electionConfig.ts

import type { WardYear } from "../../../data/boundaries/years.ts";
import type { LocalElectionYear } from "../../../types/elections.ts";
import { sourceDir } from "../../../declaration/sources.ts";

interface ElectionSourceBase {
	year: LocalElectionYear;
	boundaryYear: WardYear;
	// Path relative to data/, read at precompile time. The leading segments
	// are the dataset's id, so this points into its folder alongside meta.json.
	path: string;
}

export interface ElectionTableSourceConfig extends ElectionSourceBase {
	source: "xlsx";
	// Worksheet with one row per ward, giving its identity, electorate and
	// turnout. Votes are not read from it.
	sheet: string;
	fields: {
		code?: string; // Absent when the workbook publishes no ward codes
		name: string;
		ladName: string;
		ladCode?: string;
		turnout: string;
		electorate: string;
	};
	// Worksheet with one row per candidate, from which ward votes are counted.
	candidates: {
		sheet: string;
		fields: {
			code?: string;
			name: string;
			ladName: string;
			party: string;
			votes: string;
		};
	};
	// For a workbook without ward codes: the official ward list for the
	// boundary year, whose codes are matched by exact authority and ward name.
	wardList?: {
		path: string;
		code: string;
		name: string;
		ladName: string;
	};
	// Corrections from a code the source gives to the code of the ward the
	// election was actually held in. Each corrected record keeps sourceWardCode.
	wardCodeMap?: Record<string, string>;
}

export interface DemocracyClubElectionSourceConfig extends ElectionSourceBase {
	source: "democracy-club";
	// Polling day. The export by date also lists polls postponed to it from
	// this day, under their own later date, which are left out.
	date: string;
	// For ballots Democracy Club publishes without a GSS code, county council
	// divisions in 2017: the official division list, whose codes are matched
	// by exact county and division name.
	divisionList?: {
		path: string;
		code: string;
		name: string;
		countyName: string;
	};
	// Official lists whose codes are matched to each ballot's council by name,
	// as the export names councils but does not code them.
	authorityLists: { path: string; code: string; name: string }[];
}

// The county councils of 2016 to 2019, from the May 2017 division lookup.
const COUNTY_DIVISION_LOOKUP =
	"core/lookups/ward-to-county-electoral-division/2017-05-en/Ward_to_LAD_to_County_to_County_Electoral_Division__May_2017__Lookup_for_England.geojson";
const COUNTIES = {
	path: COUNTY_DIVISION_LOOKUP,
	code: "CTY17CD",
	name: "CTY17NM",
};

export type ElectionSourceConfig =
	ElectionTableSourceConfig | DemocracyClubElectionSourceConfig;

export const ELECTION_SOURCES: Record<string, ElectionSourceConfig> = {
	2025: {
		year: 2025,
		source: "xlsx",
		boundaryYear: 2025, // 2025 HoC data uses WD25CD codes from the May 2025 ward boundary
		path: sourceDir("local-election-2025", "LEH-2025-results-HoC.xlsx"),
		sheet: "Ward results",
		fields: {
			code: "ONS ward code",
			name: "Ward/ County Electoral District name",
			ladName: "Lower tier authority",
			turnout: "Valid vote turnout (HoC method)",
			electorate: "Electorate",
		},
		candidates: {
			sheet: "Candidates result",
			fields: {
				code: "ONS ward code",
				name: "Ward/ County Electoral District name",
				ladName: "Lower tier authority",
				party: "Party name",
				votes: "Votes cast",
			},
		},
	},
	2024: {
		year: 2024,
		boundaryYear: 2024,
		source: "xlsx",
		path: sourceDir(
			"local-election-2024",
			"LEH-2024-results-HoC-version.xlsx",
		),
		sheet: "Wards results",
		fields: {
			code: "Ward code",
			name: "Ward name",
			ladName: "Local authority name",
			ladCode: "Local authority code",
			turnout: "Turnout (%)",
			electorate: "Electorate",
		},
		candidates: {
			sheet: "Candidates results",
			fields: {
				code: "Ward code",
				name: "Ward name",
				ladName: "Local authority name",
				party: "Party name",
				votes: "Votes",
			},
		},
	},
	2023: {
		year: 2023,
		boundaryYear: 2023,
		source: "xlsx",
		path: sourceDir("local-election-2023", "LEH-Candidates-2023.xlsx"),
		sheet: "Ward_Level",
		fields: {
			name: "WARDNAME",
			ladName: "DISTRICTNAME",
			turnout: "TURNOUT",
			electorate: "ELECT",
		},
		candidates: {
			sheet: "Cand_Table",
			fields: {
				name: "WARDNAME",
				ladName: "DISTRICTNAME",
				party: "PARTYNAME",
				votes: "VOTE",
			},
		},
		// The workbook publishes no ward codes.
		wardList: {
			path: "boundaries/ward/2023-05-uk-bgc/WD_MAY_2023_UK_BGC_932649178890735580.geojson",
			code: "WD23CD",
			name: "WD23NM",
			ladName: "LAD23NM",
		},
	},
	2022: {
		year: 2022,
		boundaryYear: 2022,
		source: "xlsx",
		path: sourceDir("local-election-2022", "local-elections-2022.xlsx"),
		sheet: "Wards-results",
		fields: {
			code: "Ward code",
			name: "Ward name",
			ladName: "Local authority name",
			ladCode: "Local authority code",
			turnout: "Turnout (%)",
			electorate: "Electorate",
		},
		candidates: {
			sheet: "Candidates-results",
			fields: {
				code: "Ward code",
				name: "Ward name",
				ladName: "Local authority name",
				party: "Party name",
				votes: "Votes",
			},
		},
	},
	2021: {
		year: 2021,
		boundaryYear: 2021,
		source: "xlsx",
		path: sourceDir(
			"local-election-2021",
			"local_elections_2021_results-2.xlsx",
		),
		sheet: "Wards-results",
		fields: {
			code: "Ward/ED code",
			name: "Ward/ED name",
			ladName: "Local authority name",
			ladCode: "Local authority code",
			turnout: "Turnout (%)",
			electorate: "Electorate",
		},
		candidates: {
			sheet: "Candidates-results",
			fields: {
				code: "Ward/ED code",
				name: "Ward/ED name",
				ladName: "Local authority name",
				party: "Party name",
				votes: "Votes",
			},
		},
		// The workbook gives these wards the codes first issued in December 2022
		// for the wards that replaced them after boundary reviews in these five
		// councils, which took effect at the May 2022 elections. The 2021 votes
		// were cast in the earlier wards, so they are recorded under the codes in
		// force at the election, and every other 2021 ward in these councils
		// already carries one. Each record keeps the workbook's code as
		// sourceWardCode.
		wardCodeMap: {
			E05013874: "E05002328", // Park (Reading)
			E05013955: "E05004793", // Harpenden West
			E05013963: "E05004802", // Sopwell
			E05014120: "E05000916", // Billinge & Seneley Green
			E05014136: "E05000930", // West Park (St Helens)
			E05014147: "E05004541", // Lee East
			E05014148: "E05004542", // Lee West
			E05014152: "E05000670", // Besses (Bury)
			E05014156: "E05000674", // Holyrood (Bury)
			E05014159: "E05000677", // Pilkington Park (Bury)
			E05014163: "E05000681", // Ramsbottom (Bury)
		},
	},
	2019: {
		year: 2019,
		boundaryYear: 2019,
		source: "democracy-club",
		date: "2019-05-02",
		path: sourceDir("local-election-2019", "democracy-club-2019-05-02.csv"),
		authorityLists: [
			{
				path: "boundaries/local-authority/2019-04-uk-bgc/Local_Authority_Districts_April_2019_UK_BGC_2022_-8454321281105718192.geojson",
				code: "LAD19CD",
				name: "LAD19NM",
			},
			COUNTIES,
		],
	},
	2018: {
		year: 2018,
		boundaryYear: 2018,
		source: "democracy-club",
		date: "2018-05-03",
		path: sourceDir("local-election-2018", "democracy-club-2018-05-03.csv"),
		authorityLists: [
			{
				path: "boundaries/local-authority/2018-12-uk-bgc/LAD_December_2018_Boundaries_UK_BGC_2022_-4607993750040860815.geojson",
				code: "lad18cd",
				name: "lad18nm",
			},
			COUNTIES,
		],
	},
	2017: {
		year: 2017,
		boundaryYear: 2017,
		source: "democracy-club",
		date: "2017-05-04",
		path: sourceDir("local-election-2017", "democracy-club-2017-05-04.csv"),
		authorityLists: [
			{
				path: "boundaries/local-authority/2017-12-gb-bgc/Local_Authority_Districts_December_2017_Boundaries_GB_BGC_2022_3136182530925297806.geojson",
				code: "LAD17CD",
				name: "LAD17NM",
			},
			COUNTIES,
		],
		divisionList: {
			path: COUNTY_DIVISION_LOOKUP,
			code: "CED17CD",
			name: "CED17NM",
			countyName: "CTY17NM",
		},
	},
	2016: {
		year: 2016,
		boundaryYear: 2016,
		source: "democracy-club",
		date: "2016-05-05",
		path: sourceDir("local-election-2016", "democracy-club-2016-05-05.csv"),
		authorityLists: [
			{
				path: "boundaries/local-authority/2016-12-gb-bgc/LAD_Dec_2016_GB_BGC_2022_699407162867034067.geojson",
				code: "LAD16CD",
				name: "LAD16NM",
			},
			COUNTIES,
		],
	},
};
