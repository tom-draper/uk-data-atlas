import {
	PLACE_GEOGRAPHIES,
	releaseLabel,
	type AreaRef,
	type NamedRef,
} from "@uk-data-atlas/catalogue/place-profile";

const GEOGRAPHY_NAMES: Record<string, [singular: string, plural: string]> = {
	ward: ["Ward", "Wards"],
	localAuthority: ["Local authority", "Local authorities"],
	constituency: ["Westminster constituency", "Westminster constituencies"],
	lsoa: ["LSOA", "LSOAs"],
	msoa: ["MSOA", "MSOAs"],
	outputArea: ["Output area", "Output areas"],
	parish: ["Parish", "Parishes"],
	majorTownAndCity: ["Major town or city", "Major towns and cities"],
	policeForceArea: ["Police force area", "Police force areas"],
	// One can be a city as easily as a hamlet, so only the many are called
	// what people look for.
	builtUpArea: ["Built-up area", "Towns and villages"],
	dataZone: ["Data zone", "Data zones"],
	intermediateZone: ["Intermediate zone", "Intermediate zones"],
	scottishHealthBoard: ["Scottish health board", "Scottish health boards"],
	localEnterprisePartnership: [
		"Local enterprise partnership",
		"Local enterprise partnerships",
	],
	clinicalCommissioningGroup: [
		"Clinical commissioning group",
		"Clinical commissioning groups",
	],
	healthAndSocialCarePartnership: [
		"Health and social care partnership",
		"Health and social care partnerships",
	],
	superOutputArea: ["Super Output Area", "Super Output Areas"],
	itl1: ["ITL1", "ITL1 areas"],
	itl2: ["ITL2", "ITL2 areas"],
	itl3: ["ITL3", "ITL3 areas"],
	countyAndUnitaryAuthority: [
		"County or unitary authority",
		"Counties and unitary authorities",
	],
	ceremonialCounty: ["Ceremonial county", "Ceremonial counties"],
	countyElectoralDivision: [
		"County electoral division",
		"County electoral divisions",
	],
	districtElectoralArea: [
		"District electoral area",
		"District electoral areas",
	],
	londonAssemblyConstituency: [
		"London Assembly constituency",
		"London Assembly constituencies",
	],
	region: ["Region", "Regions"],
	country: ["Country", "Countries"],
};

// Acronyms and proper nouns keep their capitals.
const inSentence = (name: string) =>
	/^([A-Z]{2,}|Westminster)/.test(name) ? name : name.toLowerCase();

/** A geography's name inside a sentence: lower case, except an acronym. */
export const geographyNoun = (geography: string, plural = false) =>
	inSentence(geographyName(geography, plural));

/**
 * Parishes that are something else by their code: Wales has communities, and
 * the parts of England with no parish are each counted as an unparished area.
 */
const PARISH_KINDS: Record<string, string> = {
	W04: "Community",
	E43: "Unparished area",
};

/** What an area is, "Parish" or "Community", where its code tells them apart. */
export const areaKindName = (area: Pick<AreaRef, "geography" | "code">) =>
	(area.geography === "parish"
		? PARISH_KINDS[area.code.slice(0, 3)]
		: undefined) ?? geographyName(area.geography);

/** What an area is inside a sentence, after "a" or "an". */
export const areaKindNoun = (area: Pick<AreaRef, "geography" | "code">) => {
	const noun = inSentence(areaKindName(area));
	return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
};

/** "Ward", or "wards" with `plural`. */
export function geographyName(geography: string, plural = false) {
	const names = GEOGRAPHY_NAMES[geography];
	if (!names) return geography.replace(/([A-Z])/g, " $1").toLowerCase();
	return names[plural ? 1 : 0];
}

const KIND_NAMES: Record<string, [singular: string, plural: string]> = {
	country: ["Country", "Countries"],
	region: ["Region", "Regions"],
	county: ["County", "Counties"],
	"combined-authority": ["Combined authority", "Combined authorities"],
	"ceremonial-county": ["Ceremonial county", "Ceremonial counties"],
	"historic-county": ["Historic county", "Historic counties"],
	"editorial-grouping": ["Grouping of councils", "Groupings of councils"],
};

/** A named place's kind, as a reader would put it. */
export const namedKindName = (kind: string, plural = false) =>
	KIND_NAMES[kind]?.[plural ? 1 : 0] ?? kind.replace(/-/g, " ");

/** What any index row's kind means: a geography or a named place's kind. */
export const placeKindName = (kind: string, id = "") =>
	(PLACE_GEOGRAPHIES as readonly string[]).includes(kind)
		? areaKindName({ geography: kind, code: id })
		: namedKindName(kind);

const COUNTRY_NAMES: Record<string, string> = {
	E: "England",
	W: "Wales",
	S: "Scotland",
	N: "Northern Ireland",
};

/** The nation an area code belongs to, from its first letter. */
export const countryOf = (code: string) => COUNTRY_NAMES[code[0] ?? ""];

/** The page for an area, when its geography has profiles. */
export const areaHref = (area: Pick<AreaRef, "geography" | "code">) =>
	(PLACE_GEOGRAPHIES as readonly string[]).includes(area.geography)
		? `/places/${area.code}`
		: undefined;

export const namedHref = (place: Pick<NamedRef, "id">) => `/places/${place.id}`;

/** `2023-04-01` → `April 2023`; a release id's leading date reads the same. */
export const dateLabel = releaseLabel;

/** "A", "A and B", "A, B and C". */
export function listNames(names: string[]) {
	if (names.length <= 1) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
