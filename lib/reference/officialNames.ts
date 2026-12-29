/**
 * The name each dataset's publisher gives it, word for word, keyed by the
 * dataset's public id. The Atlas names datasets in plain words, so its pages
 * also give the publisher's, for people searching by it.
 *
 * Read from the page `sourceUrl` points at, or the publisher's page for the
 * same release. A census table also gives its reference. A dataset is left out
 * where its publisher has no one name for it, as with election results, or
 * where the page couldn't be read.
 */
export const OFFICIAL_NAMES: Readonly<Record<string, string>> = {
	"adult-social-care-activity":
		"Adult social care activity report, England: 2024 to 2025",
	"adult-social-care-outcomes":
		"Measures from the adult social care outcomes framework, England: 2024 to 2025",
	"air-quality": "Modelled background pollution data",
	broadband: "Connected Nations 2025",
	"business-activity": "UK business: activity, size and location",
	"car-availability": "Car or van availability (TS045)",
	"child-poverty":
		"Children in low income families: local area statistics 2022 to 2025",
	"claimant-count": "Claimant count by sex and age",
	"council-tax":
		"Council Tax levels set by local authorities in England 2026 to 2027",
	crime: "Crime in England and Wales: Police Force Area data tables",
	"electric-vehicle-chargers":
		"Electric vehicle charging infrastructure statistics",
	"electricity-consumption":
		"Region, strategic authority and local authority electricity consumption statistics",
	ethnicity: "Ethnic group (TS021)",
	"fuel-poverty": "Fuel poverty statistics",
	"gas-consumption":
		"Region, strategic authority and local authority gas consumption statistics",
	"general-health": "General health (TS037)",
	"ghg-emissions":
		"UK local authority and regional greenhouse gas emissions statistics, 2005 to 2024",
	homelessness: "Tables on homelessness",
	"house-price": "Median house prices by ward: HPSSA dataset 37",
	"housing-affordability": "House price to residence-based earnings ratio",
	"housing-tenure": "Tenure (TS054)",
	imd: "English indices of deprivation 2025",
	income: "Earnings and hours worked, place of residence by local authority: ASHE Table 8",
	jobs: "Jobs density",
	"life-expectancy":
		"Life expectancy for local areas of the UK: between 2001 to 2003 and 2022 to 2024",
	"local-government-finance":
		"Local authority revenue expenditure and financing England: 2026 to 2027 budget",
	"mobile-coverage": "Connected Nations 2025",
	"net-additional-dwellings": "Housing supply: net additional dwellings",
	"nhs-waiting": "Referral to Treatment (RTT) Waiting Times",
	nimdm: "Northern Ireland Multiple Deprivation Measure 2017 (NIMDM2017)",
	"planning-applications": "Live tables on planning application statistics",
	population:
		"Ward-level population estimates (official statistics in development)",
	"population-uk":
		"Estimates of the population for the UK, England, Wales, Scotland, and Northern Ireland",
	"public-health": "Public Health Outcomes Framework",
	"pupil-absence": "Pupil absence in schools in England",
	qualification: "Highest level of qualification (TS067)",
	"regional-gdp": "Regional gross domestic product: all ITL regions",
	"road-collisions": "Road safety open data",
	"school-performance": "Key stage 4 performance",
	"school-performance-disadvantage": "Key stage 4 performance",
	simd: "Scottish Index of Multiple Deprivation 2020",
	"travel-to-work": "Method used to travel to work (TS061)",
	unemployment:
		"M01 Regional labour market: Modelled unemployment for local and unitary authorities",
	waste: "Local authority collected waste management - annual results",
	"workplace-income":
		"Earnings and hours worked, place of work by local authority: ASHE Table 7",
};
