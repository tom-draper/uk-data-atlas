/** One figure of a topic, such as burglary. */
export type Measure = {
	label: string;
	about: string;
	/** Its in-depth page, its ranked map, or its chart on the history page. */
	page: string;
	/** Its extremes say little, as when they only follow the size of an area. */
	hideExtremes?: true;
};

/** What a visitor looks for, such as health. */
export type TopicEntry = {
	/** The topic's page. One with a single measure links straight to it. */
	slug?: string;
	label: string;
	about: string;
	/** The history charts its page opens with, where it has no in-depth page. */
	charts?: readonly string[];
	measures: readonly Measure[];
};

/** The pages with a chart, rankings and what the words mean. */
export const IN_DEPTH_SLUGS = [
	"population",
	"pay",
	"house-prices",
	"council-tax",
	"life-expectancy",
	"crime",
] as const;

export type InDepthSlug = (typeof IN_DEPTH_SLUGS)[number];

export const topicPath = (slug: string) => `/topics/${slug}`;

/**
 * Everything the atlas covers, as the menu, homepage and topics page list it.
 * A new measure joins a topic here, so the menu stays the same length.
 */
export const TOPICS_BY_GROUP: readonly {
	label: string;
	about: string;
	topics: readonly TopicEntry[];
}[] = [
	{
		label: "People",
		about: "Who lives here, how they are doing and how that is changing.",
		topics: [
			{
				slug: "population",
				label: "Population",
				about: "How many people live here, their ages and where numbers are growing",
				measures: [
					{
						label: "Population",
						about: "Residents of every council area",
						page: "population",
					},
					{
						label: "Population growth",
						about: "Where numbers are rising and falling fastest",
						page: "population-growth",
					},
					{
						label: "Age",
						about: "Typical age, and the share under 18 or over 65",
						page: "population-age",
					},
					{
						label: "Women and men",
						about: "The balance between them in each ward",
						page: "population-gender",
					},
					{
						label: "Population density",
						about: "Where people live closest together",
						page: "population-density",
					},
				],
			},
			{
				label: "Ethnicity",
				about: "Ethnic groups at the 2021 Census",
				measures: [
					{
						label: "Ethnicity",
						about: "Ethnic groups at the 2021 Census",
						page: "ethnicity",
					},
				],
			},
			{
				slug: "poverty",
				label: "Poverty and deprivation",
				about: "Low incomes, cold homes and the most deprived areas",
				measures: [
					{
						label: "Child poverty",
						about: "Children in low-income families",
						page: "child-poverty",
					},
					{
						label: "Fuel poverty",
						about: "Homes that struggle to pay for heating",
						page: "fuel-poverty",
					},
					{
						label: "Deprivation in England",
						about: "Where the most deprived neighbourhoods are",
						page: "imd",
					},
					{
						label: "Deprivation in Scotland",
						about: "Scotland's own index, by council area",
						page: "simd",
					},
					{
						label: "Deprivation in Wales",
						about: "Wales's own index, by council area",
						page: "wimd",
					},
					{
						label: "Deprivation in Northern Ireland",
						about: "Northern Ireland's own index, by council area",
						page: "nimdm",
					},
				],
			},
			{
				slug: "health",
				label: "Health and care",
				about: "How long people live, how well they are and the care they get",
				charts: ["life-expectancy"],
				measures: [
					{
						label: "Life expectancy",
						about: "How long a baby born today might expect to live",
						page: "life-expectancy",
					},
					{
						label: "General health",
						about: "How people rated their own health at the Census",
						page: "general-health",
					},
					{
						label: "Healthy weight",
						about: "Adults and children who are overweight",
						page: "overweight-adults",
					},
					{
						label: "Smoking",
						about: "Adults who smoke, by council area",
						page: "public-health",
					},
					{
						label: "NHS waiting times",
						about: "Patients waiting more than 18 weeks",
						page: "nhs-waiting",
					},
					{
						label: "Social care",
						about: "Adults with long-term support from their council",
						page: "adult-social-care-activity",
					},
				],
			},
			{
				slug: "education",
				label: "Education",
				about: "School results, absence and qualifications",
				measures: [
					{
						label: "GCSE results",
						about: "Pupils passing English and maths",
						page: "school-performance",
					},
					{
						label: "Disadvantaged pupils",
						about: "How far their results fall behind",
						page: "school-performance-disadvantage",
					},
					{
						label: "Pupil absence",
						about: "How much school is missed",
						page: "pupil-absence",
					},
					{
						label: "Qualifications",
						about: "Residents with a degree, and with none",
						page: "qualification",
					},
				],
			},
		],
	},
	{
		label: "Homes",
		about: "What homes cost, who owns them and how many are built.",
		topics: [
			{
				slug: "house-prices",
				label: "House prices and affordability",
				about: "What homes cost, and how that compares with pay",
				measures: [
					{
						label: "House prices",
						about: "Prices since 1968, and by ward today",
						page: "house-prices",
					},
					{
						label: "Affordability",
						about: "House prices compared with local earnings",
						page: "housing-affordability",
					},
				],
			},
			{
				slug: "renting-and-owning",
				label: "Renting, owning and homelessness",
				about: "Who owns, who rents and who has no home of their own",
				measures: [
					{
						label: "Owning and renting",
						about: "Homes owned, privately rented and socially rented",
						page: "housing-tenure",
					},
					{
						label: "Homelessness",
						about: "Households living in temporary accommodation",
						page: "homelessness",
					},
				],
			},
			{
				slug: "building",
				label: "Building and planning",
				about: "Homes added, and applications to build",
				measures: [
					{
						label: "New homes",
						about: "Homes added in a year",
						page: "net-additional-dwellings",
					},
					{
						label: "Planning applications",
						about: "Applications each council receives",
						page: "planning-applications",
					},
				],
			},
		],
	},
	{
		label: "Work and economy",
		about: "Pay, jobs, prices and growth.",
		topics: [
			{
				slug: "pay",
				label: "Pay",
				about: "What people earn, by where they live and where they work",
				measures: [
					{
						label: "Pay",
						about: "Typical yearly pay of the people living in each area",
						page: "pay",
					},
					{
						label: "Pay by workplace",
						about: "Typical yearly pay of the jobs based in each area",
						page: "workplace-income",
					},
				],
			},
			{
				slug: "jobs",
				label: "Jobs and unemployment",
				about: "How many jobs there are, and how many people are out of work",
				charts: ["unemployment"],
				measures: [
					{
						label: "Jobs",
						about: "How many jobs there are, and for how many residents",
						page: "jobs",
					},
					{
						label: "Unemployment",
						about: "People out of work and looking for it",
						page: "unemployment",
					},
					{
						label: "Unemployment benefits",
						about: "The share of people claiming them",
						page: "claimant-count",
					},
				],
			},
			{
				label: "Business",
				about: "Registered businesses in each area",
				measures: [
					{
						label: "Businesses",
						about: "Registered businesses in each area",
						page: "business-activity",
					},
				],
			},
			{
				slug: "economy",
				label: "Economic growth",
				about: "What the UK and each area produces",
				charts: ["gdp-per-head"],
				measures: [
					{
						label: "Economic growth",
						about: "What the UK produces for each person",
						page: "history#gdp-per-head",
					},
					{
						label: "Local economies",
						about: "The value of what each area produces (GDP)",
						page: "regional-gdp",
					},
				],
			},
			{
				slug: "prices",
				label: "Prices and interest rates",
				about: "How fast prices rise, and the Bank of England's rate",
				charts: ["inflation", "bank-rate"],
				measures: [
					{
						label: "Inflation",
						about: "How fast prices have risen since 1950",
						page: "history#inflation",
					},
					{
						label: "Interest rates",
						about: "The Bank of England's rate, year by year",
						page: "history#bank-rate",
					},
				],
			},
		],
	},
	{
		label: "Society and state",
		about: "Crime, votes and public money.",
		topics: [
			{
				slug: "crime",
				label: "Crime",
				about: "Recorded crime over time and by area",
				measures: [
					{
						label: "Crime",
						about: "Recorded crime over time and by area",
						page: "crime",
					},
					{
						label: "Burglary",
						about: "Burglaries for every 1,000 residents",
						page: "burglary",
					},
				],
			},
			{
				slug: "elections",
				label: "Elections and referendums",
				about: "Results for every seat, ward and council area",
				measures: [
					{
						label: "General elections",
						about: "Winners, majorities and turnout since 2010",
						page: "general-election",
					},
					{
						label: "Local elections",
						about: "The latest result in each ward",
						page: "local-election",
					},
					{
						label: "County elections",
						about: "The latest result in each county division",
						page: "county-election",
					},
					{
						label: "Brexit vote",
						about: "How each area voted in 2016",
						page: "brexit",
					},
					{
						label: "Brexit by constituency",
						about: "The estimated vote in each seat in England",
						page: "brexit-constituency",
					},
				],
			},
			{
				slug: "public-finances",
				label: "Public finances and council tax",
				about: "What the country owes, what councils spend and what you pay",
				charts: ["debt"],
				measures: [
					{
						label: "Government debt",
						about: "What is owed, against the size of the economy",
						page: "history#debt",
					},
					{
						label: "Council spending",
						about: "What councils plan to spend on education",
						page: "local-government-finance",
						hideExtremes: true,
					},
					{
						label: "Council tax",
						about: "The bill since 1993, and in each council area",
						page: "council-tax",
					},
				],
			},
		],
	},
	{
		label: "Environment",
		about: "The air, the climate, and what we use and throw away.",
		topics: [
			{
				slug: "air-and-emissions",
				label: "Air and emissions",
				about: "Air pollution and greenhouse gases",
				measures: [
					{
						label: "Air pollution",
						about: "Nitrogen dioxide and fine particles",
						page: "air-quality",
					},
					{
						label: "Greenhouse gases",
						about: "Emissions for each person",
						page: "ghg-emissions",
					},
				],
			},
			{
				slug: "energy",
				label: "Energy use",
				about: "How much electricity and gas each area uses",
				measures: [
					{
						label: "Electricity use",
						about: "How much electricity each area uses",
						page: "electricity-consumption",
					},
					{
						label: "Gas use",
						about: "How much gas each area uses",
						page: "gas-consumption",
					},
				],
			},
			{
				label: "Waste and recycling",
				about: "Household waste, and how much is recycled",
				measures: [
					{
						label: "Waste and recycling",
						about: "Household waste, and how much is recycled",
						page: "waste",
					},
				],
			},
		],
	},
	{
		label: "Infrastructure",
		about: "Getting around and staying connected.",
		topics: [
			{
				slug: "transport",
				label: "Transport",
				about: "Commuting, cars, chargers and road safety",
				measures: [
					{
						label: "Commuting",
						about: "How people travelled to work at the 2021 Census",
						page: "travel-to-work",
					},
					{
						label: "Car ownership",
						about: "Households with and without a car",
						page: "car-availability",
					},
					{
						label: "Electric car chargers",
						about: "Public charging points",
						page: "electric-vehicle-chargers",
					},
					{
						label: "Road safety",
						about: "Collisions and how serious they were",
						page: "road-collisions",
					},
				],
			},
			{
				slug: "broadband-and-mobile",
				label: "Broadband and mobile",
				about: "Where homes can get full fibre and 5G",
				measures: [
					{
						label: "Broadband",
						about: "Homes that can get full fibre",
						page: "broadband",
					},
					{
						label: "Mobile coverage",
						about: "Premises with 5G from every operator",
						page: "mobile-coverage",
					},
				],
			},
		],
	},
];
