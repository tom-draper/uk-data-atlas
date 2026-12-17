/**
 * The geography pages: a friendly name and explanation for each kind of area
 * the Atlas holds boundaries for. Releases, area counts and the data on each
 * are generated from the catalogue; the docs tests check every geography in
 * the boundary registry has an entry here.
 */

export interface GeographyGroup {
	id: string;
	title: string;
}

export interface GeographyContent {
	slug: string;
	title: string;
	/** One area of the geography, for labels: "Parish", "Police force area". */
	singular: string;
	group: string;
	intro: string;
}

export const GEOGRAPHY_GROUPS: GeographyGroup[] = [
	{ id: "administrative", title: "Councils and regions" },
	{ id: "electoral", title: "Elections" },
	{ id: "statistical", title: "Statistical areas" },
	{ id: "services", title: "Health, police and fire" },
];

export const GEOGRAPHIES: Record<string, GeographyContent> = {
	country: {
		slug: "countries",
		title: "Countries",
		singular: "Country",
		group: "administrative",
		intro: "England, Wales, Scotland and Northern Ireland.",
	},
	region: {
		slug: "regions",
		title: "Regions",
		singular: "Region",
		group: "administrative",
		intro: "The nine regions of England, such as the North West and London. Many national statistics are summarised at this level.",
	},
	countyAndUnitaryAuthority: {
		slug: "counties-and-unitary-authorities",
		title: "Counties and unitary authorities",
		singular: "County or unitary authority",
		group: "administrative",
		intro: "The upper tier of local government: county councils, unitary authorities, and metropolitan and London boroughs.",
	},
	localAuthority: {
		slug: "local-authorities",
		title: "Local authorities",
		singular: "Local authority",
		group: "administrative",
		intro: "Local authority districts, the councils that run local services, such as Leeds, Cornwall or Glasgow City. They're the most common geography for official statistics, and most data in the Atlas is published on them.",
	},
	ceremonialCounty: {
		slug: "ceremonial-counties",
		title: "Ceremonial counties",
		singular: "Ceremonial county",
		group: "administrative",
		intro: "The counties most people mean by a county, such as Greater Manchester, Kent or Dyfed: the ceremonial counties of England and preserved counties of Wales. They have no council or GSS code of their own, so the Atlas builds them from the local authority districts within them.",
	},
	combinedAuthority: {
		slug: "combined-authorities",
		title: "Combined authorities",
		singular: "Combined authority",
		group: "administrative",
		intro: "Groups of English councils that work together under a mayor or a combined county authority, such as Greater Manchester or the West Midlands.",
	},
	localEnterprisePartnership: {
		slug: "local-enterprise-partnerships",
		title: "Local enterprise partnerships",
		singular: "Local enterprise partnership",
		group: "administrative",
		intro: "Business-led partnerships of councils in England that steered local economic growth until 2024. Some areas belonged to two of them at once.",
	},
	parish: {
		slug: "parishes",
		title: "Parishes",
		singular: "Parish",
		group: "administrative",
		intro: "Civil parishes and Welsh communities, the smallest tier of local government, together with the unparished areas between them, so they cover England and Wales completely.",
	},
	localPlanningAuthority: {
		slug: "local-planning-authorities",
		title: "Local planning authorities",
		singular: "Local planning authority",
		group: "administrative",
		intro: "The bodies that decide planning applications. Mostly councils, but also national park authorities and development corporations.",
	},
	nationalPark: {
		slug: "national-parks",
		title: "National parks",
		singular: "National park",
		group: "administrative",
		intro: "The fifteen national parks of England, Wales and Scotland.",
	},
	constituency: {
		slug: "westminster-constituencies",
		title: "Westminster constituencies",
		singular: "Westminster constituency",
		group: "electoral",
		intro: "The areas that each elect a Member of Parliament to the House of Commons. The Atlas holds release history from 2015, including boundaries from before and after the 2024 general-election redraw.",
	},
	ward: {
		slug: "wards",
		title: "Wards",
		singular: "Ward",
		group: "electoral",
		intro: "Electoral wards, the areas that elect local councillors. They're redrawn often, so the Atlas holds a range of historical releases from 2011 onward.",
	},
	countyElectoralDivision: {
		slug: "county-electoral-divisions",
		title: "County electoral divisions",
		singular: "County electoral division",
		group: "electoral",
		intro: "The areas English county councils are elected by, the county council equivalent of wards.",
	},
	districtElectoralArea: {
		slug: "district-electoral-areas",
		title: "District electoral areas",
		singular: "District electoral area",
		group: "electoral",
		intro: "The groups of wards that elect Northern Ireland's 11 councils, each returning five to seven councillors by single transferable vote.",
	},
	londonAssemblyConstituency: {
		slug: "london-assembly-constituencies",
		title: "London Assembly constituencies",
		singular: "London Assembly constituency",
		group: "electoral",
		intro: "The 14 constituencies that each elect one member of the London Assembly, built from two or three whole boroughs (City and East also takes in the City of London).",
	},
	scottishParliamentaryConstituency: {
		slug: "scottish-parliament-constituencies",
		title: "Scottish Parliament constituencies",
		singular: "Scottish Parliament constituency",
		group: "electoral",
		intro: "The 73 constituencies that each elect a member of the Scottish Parliament.",
	},
	scottishParliamentaryRegion: {
		slug: "scottish-parliament-regions",
		title: "Scottish Parliament regions",
		singular: "Scottish Parliament region",
		group: "electoral",
		intro: "The eight regions that elect the Scottish Parliament's additional members.",
	},
	historicalConstituency: {
		slug: "historical-constituencies",
		title: "Historical Westminster constituencies",
		singular: "Historical Westminster constituency",
		group: "electoral",
		intro: "Westminster constituencies on each set of boundaries from 1918 to 2005, as the House of Commons Library numbers them. No boundaries are published for them, so they have names but no shapes.",
	},
	seneddConstituency: {
		slug: "senedd-constituencies",
		title: "Senedd constituencies",
		singular: "Senedd constituency",
		group: "electoral",
		intro: "The 40 constituencies that each elect a member of the Senedd, the Welsh Parliament.",
	},
	seneddElectoralRegion: {
		slug: "senedd-regions",
		title: "Senedd regions",
		singular: "Senedd region",
		group: "electoral",
		intro: "The five regions that elect the Senedd's additional members.",
	},
	outputArea: {
		slug: "output-areas",
		title: "Output areas",
		singular: "Output area",
		group: "statistical",
		intro: "The smallest areas census statistics are published for in England and Wales, of around 100 to 625 people. LSOAs are built from them.",
	},
	lsoa: {
		slug: "lsoas",
		title: "Lower layer super output areas (LSOAs)",
		singular: "LSOA",
		group: "statistical",
		intro: "Small neighbourhoods of around 1,000 to 3,000 people in England and Wales, designed for statistics. Deprivation indices and other small-area data are published on them.",
	},
	msoa: {
		slug: "msoas",
		title: "Middle layer super output areas (MSOAs)",
		singular: "MSOA",
		group: "statistical",
		intro: "Areas of around 5,000 to 15,000 people in England and Wales, built from LSOAs and sitting between them and local authorities.",
	},
	dataZone: {
		slug: "data-zones",
		title: "Data zones",
		singular: "Data zone",
		group: "statistical",
		intro: "Scotland's small areas for statistics, similar to LSOAs in England and Wales. The Scottish Index of Multiple Deprivation is published on them. Northern Ireland's Census 2021 data zones are held here too.",
	},
	intermediateZone: {
		slug: "intermediate-zones",
		title: "Intermediate zones",
		singular: "Intermediate zone",
		group: "statistical",
		intro: "Scottish areas of around 2,500 to 6,000 people, built from data zones and sitting between them and council areas, much like MSOAs in England and Wales.",
	},
	superOutputArea: {
		slug: "northern-ireland-super-output-areas",
		title: "Northern Ireland super output areas",
		singular: "Northern Ireland super output area",
		group: "statistical",
		intro: "Northern Ireland's small areas for statistics. The Northern Ireland Multiple Deprivation Measure is published on them.",
	},
	itl1: {
		slug: "itl1",
		title: "ITL1 regions",
		singular: "ITL1 region",
		group: "statistical",
		intro: "The top tier of International Territorial Levels, used for regional economic statistics: the nine English regions plus Wales, Scotland and Northern Ireland.",
	},
	itl2: {
		slug: "itl2",
		title: "ITL2 areas",
		singular: "ITL2 area",
		group: "statistical",
		intro: "The middle tier of International Territorial Levels, used for regional economic statistics.",
	},
	itl3: {
		slug: "itl3",
		title: "ITL3 areas",
		singular: "ITL3 area",
		group: "statistical",
		intro: "The most detailed tier of International Territorial Levels, where regional GDP and productivity are published.",
	},
	travelToWorkArea: {
		slug: "travel-to-work-areas",
		title: "Travel to work areas",
		singular: "Travel to work area",
		group: "statistical",
		intro: "Areas where most residents also work, drawn from commuting patterns rather than administrative lines. They're a good approximation of local labour markets.",
	},
	builtUpArea: {
		slug: "built-up-areas",
		title: "Built-up areas",
		singular: "Built-up area",
		group: "statistical",
		intro: "The towns, cities and villages of Great Britain, drawn around their built-up land rather than council lines.",
	},
	majorTownAndCity: {
		slug: "major-towns-and-cities",
		title: "Major towns and cities",
		singular: "Major town or city",
		group: "statistical",
		intro: "The built-up extents of the largest towns and cities in England and Wales. Useful for giving a map context, rather than for joining data to.",
	},
	postcodeDistrict: {
		slug: "postcode-districts",
		title: "Postcode districts",
		singular: "Postcode district",
		group: "statistical",
		intro: "The outward part of a postcode, such as SW1A. The Atlas builds them from the postcodes in the ONS Postcode Directory, so they have no drawn boundary, and weights them onto official areas.",
	},
	postcodeSector: {
		slug: "postcode-sectors",
		title: "Postcode sectors",
		singular: "Postcode sector",
		group: "statistical",
		intro: "A postcode district and the first digit of the inward part, such as SW1A 1. Like districts, they're built from the ONS Postcode Directory's postcodes rather than drawn boundaries.",
	},
	integratedCareBoard: {
		slug: "integrated-care-boards",
		title: "Integrated care boards",
		singular: "Integrated care board",
		group: "services",
		intro: "The NHS bodies that plan health services across England. NHS waiting times are reported on them.",
	},
	subIntegratedCareBoardLocation: {
		slug: "sub-icb-locations",
		title: "Sub-ICB locations",
		singular: "Sub-ICB location",
		group: "services",
		intro: "The areas within each integrated care board, which took over from clinical commissioning groups.",
	},
	clinicalCommissioningGroup: {
		slug: "clinical-commissioning-groups",
		title: "Clinical commissioning groups",
		singular: "Clinical commissioning group",
		group: "services",
		intro: "The NHS bodies that commissioned local health services in England until July 2022, when integrated care boards replaced them. Older NHS statistics are published on them.",
	},
	nhsEnglandRegion: {
		slug: "nhs-england-regions",
		title: "NHS England regions",
		singular: "NHS England region",
		group: "services",
		intro: "The seven regions NHS England is organised into, above the integrated care boards.",
	},
	localHealthBoard: {
		slug: "local-health-boards",
		title: "Welsh local health boards",
		singular: "Welsh local health board",
		group: "services",
		intro: "The seven boards that plan and deliver NHS services in Wales.",
	},
	scottishHealthBoard: {
		slug: "scottish-health-boards",
		title: "Scottish health boards",
		singular: "Scottish health board",
		group: "services",
		intro: "The 14 territorial boards that plan and deliver NHS services in Scotland.",
	},
	healthAndSocialCarePartnership: {
		slug: "health-and-social-care-partnerships",
		title: "Health and social care partnerships",
		singular: "Health and social care partnership",
		group: "services",
		intro: "The 31 partnerships of NHS boards and councils that run community health and social care in Scotland.",
	},
	policeForceArea: {
		slug: "police-force-areas",
		title: "Police force areas",
		singular: "Police force area",
		group: "services",
		intro: "The 43 territorial police forces of England and Wales.",
	},
	communitySafetyPartnership: {
		slug: "community-safety-partnerships",
		title: "Community safety partnerships",
		singular: "Community safety partnership",
		group: "services",
		intro: "Local partnerships of councils, police and other services that tackle crime. Police recorded crime is published on them, so they're the geography for the Atlas's crime data.",
	},
	fireAndRescueAuthority: {
		slug: "fire-and-rescue-authorities",
		title: "Fire and rescue authorities",
		singular: "Fire and rescue authority",
		group: "services",
		intro: "The 47 fire and rescue services of England and Wales.",
	},
};
