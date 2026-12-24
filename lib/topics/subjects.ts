import { hasRankingFor } from "@/lib/atlas/rankingPages";
import { TOPIC_SLUGS, topicPath } from "@/lib/topics/topicList";

type Subject = {
	label: string;
	about: string;
	/** Its topic page, its ranked map, or its chart on the history page. */
	page: string;
};

/** What the atlas covers, as the homepage lists it. */
const GROUPS: { label: string; about: string; subjects: Subject[] }[] = [
	{
		label: "People",
		about: "How many people live here, and how that is changing.",
		subjects: [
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
			{
				label: "Ethnicity",
				about: "Ethnic groups at the 2021 Census",
				page: "ethnicity",
			},
		],
	},
	{
		label: "Work and pay",
		about: "What people earn, and the jobs they do.",
		subjects: [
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
			{
				label: "Businesses",
				about: "Registered businesses in each area",
				page: "business-activity",
			},
		],
	},
	{
		label: "The economy",
		about: "Prices, growth and what the country owes.",
		subjects: [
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
			{
				label: "Government debt",
				about: "What is owed, against the size of the economy",
				page: "history#debt",
			},
			{
				label: "Council spending",
				about: "What councils plan to spend on education",
				page: "local-government-finance",
			},
		],
	},
	{
		label: "Housing",
		about: "What homes cost, who owns them and how many are built.",
		subjects: [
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
			{
				label: "Owning and renting",
				about: "Homes owned, privately rented and socially rented",
				page: "housing-tenure",
			},
			{
				label: "Council tax",
				about: "The bill since 1993, and in each council area",
				page: "council-tax",
			},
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
			{
				label: "Homelessness",
				about: "Households living in temporary accommodation",
				page: "homelessness",
			},
		],
	},
	{
		label: "Health",
		about: "How long people live, how well they are and the care they get.",
		subjects: [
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
		label: "Education",
		about: "Results, absence and qualifications.",
		subjects: [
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
	{
		label: "Society",
		about: "Crime, poverty and deprivation.",
		subjects: [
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
		label: "Politics",
		about: "Results for every seat, ward and council area.",
		subjects: [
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
		label: "Environment",
		about: "The air, the climate, and what we use and throw away.",
		subjects: [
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
			{
				label: "Waste and recycling",
				about: "Household waste, and how much is recycled",
				page: "waste",
			},
		],
	},
	{
		label: "Getting around",
		about: "Roads, travel and staying connected.",
		subjects: [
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
];

function subjectHref(page: string) {
	const topic = TOPIC_SLUGS.find((slug) => slug === page);
	if (topic) return topicPath(topic);
	if (page.startsWith("history#")) return `/${page}`;
	const place = [
		"united-kingdom",
		"england",
		"scotland",
		"wales",
		"northern-ireland",
	].find((slug) => hasRankingFor(slug, page));
	if (!place) throw new Error(`No page for the subject ${page}`);
	return `/maps/${place}/${page}`;
}

export const SUBJECT_GROUPS = GROUPS.map(({ subjects, ...group }) => ({
	...group,
	subjects: subjects.map(({ page, ...subject }) => ({
		...subject,
		href: subjectHref(page),
	})),
}));
