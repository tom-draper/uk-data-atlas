import type {
	PlaceIndex,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";
import { gazetteer } from "@/lib/data/gazetteer/static";
import { normalise } from "@/lib/places/search";
import type { SelectedArea } from "@/lib/types";

/** A ward found by search. */
export type SearchedWard = {
	/** Its current code. */
	code: string;
	name: string;
	/** The code of the council it is in. */
	council: string;
	/** The codes of the council's past wards of the same name, newest first. */
	past: readonly string[];
};

const UNITED_KINGDOM = "United Kingdom";

const NATIONS: Readonly<Record<string, string>> = {
	E: "England",
	N: "Northern Ireland",
	S: "Scotland",
	W: "Wales",
};

/** The most councils a place can hold and still show a ward clearly. */
const CLOSE_VIEW_COUNCILS = 20;

let placeOfCouncil: Map<string, string> | undefined;

/**
 * The atlas place that shows a council: its own, or the smallest one it is
 * part of, such as Halifax for Calderdale.
 */
export function councilPlace(code: string): string | undefined {
	if (!placeOfCouncil) {
		placeOfCouncil = new Map();
		const sizes = new Map<string, number>();
		for (const place of gazetteer.places()) {
			const members = gazetteer.membersOf(place);
			for (const member of members)
				if (members.length < (sizes.get(member) ?? Infinity)) {
					sizes.set(member, members.length);
					placeOfCouncil.set(member, place);
				}
		}
	}
	return placeOfCouncil.get(code);
}

/** The combined authority, region or nation a council is in. */
function councilContainer(code: string): string | undefined {
	const combined = gazetteer
		.places()
		.find(
			(place) =>
				gazetteer.namedLocation(place)?.kind === "combined-authority" &&
				gazetteer.membersOf(place).includes(code),
		);
	return (
		combined ??
		gazetteer.ancestors(code).find(({ level }) => level === "region")
			?.name ??
		NATIONS[code[0]!]
	);
}

/** A step of the way to what is shown; one with a place can be opened. */
export type TrailStep = { name: string; place?: string };

/**
 * The way from the UK to the area shown: its region, its council, then the
 * area itself.
 */
export function atlasTrail(
	location: string,
	area: Pick<SelectedArea, "type" | "code"> | null,
	areaName: string,
	/** The code of the council the area is in, where it is in one. */
	council: string | undefined,
): TrailStep[] {
	const steps: TrailStep[] = [{ name: "UK", place: UNITED_KINGDOM }];
	const add = (name: string | undefined, place = name) => {
		if (name && !steps.some((step) => step.place === place))
			steps.push({ name, place });
	};
	const members = gazetteer.membersOf(location);
	const councilCode = area?.type === "localAuthority" ? area.code : council;
	const only = members.length === 1 ? members[0] : undefined;
	if (only) add(councilContainer(only));
	add(location);
	if (councilCode && !only) {
		if (location === UNITED_KINGDOM) add(councilContainer(councilCode));
		if (area?.type !== "localAuthority")
			add(gazetteer.get(councilCode)?.name, councilPlace(councilCode));
	}
	if (area && steps.at(-1)?.name !== areaName) steps.push({ name: areaName });
	return steps;
}

/** The place to open for a council's ward: the one shown, if close enough. */
export function viewForCouncil(
	code: string,
	location: string,
): string | undefined {
	const members = gazetteer.membersOf(location);
	return members.length <= CLOSE_VIEW_COUNCILS && members.includes(code)
		? location
		: councilPlace(code);
}

export type AtlasPlace = {
	/** Unlike any other result's. */
	id: string;
	name: string;
	/** What it is, such as "Ward, Trafford". */
	detail: string;
	population?: number;
	/** The place to open, or the ward's council to open it from. */
	place?: string;
	ward?: SearchedWard;
};

/** A ward of the index, with the council and past wards it goes by. */
export function searchedWard(
	index: PlaceIndex,
	[code, name, , parent]: PlaceIndexEntry,
): SearchedWard | undefined {
	const council =
		parent && gazetteer.resolveName(parent, "localAuthority")[0];
	if (!council) return undefined;
	return {
		code,
		name,
		council: council.code,
		past: index.areas
			.filter(
				([other, otherName, kind, otherParent]) =>
					kind === "ward" &&
					other !== code &&
					otherName === name &&
					otherParent === parent,
			)
			.map(([other]) => other)
			.reverse(),
	};
}

const KINDS: Readonly<Record<string, string>> = {
	country: "Nation",
	region: "Region",
	"combined-authority": "Combined authority",
	county: "County",
	"local-authority": "Council",
};

/** Every place the atlas opens, the most populous first. */
export function atlasPlaces(
	populations: Readonly<Record<string, number>> | undefined,
): AtlasPlace[] {
	return gazetteer
		.places()
		.map((name) => ({
			id: name,
			name,
			detail:
				KINDS[gazetteer.namedLocation(name)?.kind ?? ""] ??
				"City or town",
			population: populations?.[name],
			place: name,
		}))
		.sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
}

const RESULTS = 8;

/**
 * The places and wards whose name matches, best first: the whole name, then
 * its start, then any later word. Places come before wards of the same rank.
 */
export function searchAtlasPlaces(
	places: readonly AtlasPlace[],
	index: PlaceIndex | undefined,
	query: string,
): AtlasPlace[] {
	const text = normalise(query);
	if (!text) return [];
	const rankOf = (name: string) => {
		const named = normalise(name);
		if (named === text) return 0;
		if (named.startsWith(text)) return 1;
		return ` ${named}`.includes(` ${text}`) ? 2 : undefined;
	};
	const found: { rank: number; result: AtlasPlace }[] = [];
	const wards: { rank: number; entry: PlaceIndexEntry }[] = [];
	for (const place of places) {
		const rank = rankOf(place.name);
		if (rank !== undefined) found.push({ rank: rank * 2, result: place });
	}
	for (const entry of index?.areas ?? []) {
		const [, name, kind, parent, , lastYear] = entry;
		if (kind !== "ward" || lastYear !== null || !parent) continue;
		const rank = rankOf(name);
		if (rank !== undefined) wards.push({ rank: rank * 2 + 1, entry });
	}
	wards.sort((a, b) => a.rank - b.rank);
	for (const { rank, entry } of wards.slice(0, RESULTS)) {
		const ward = searchedWard(index!, entry);
		if (ward)
			found.push({
				rank,
				result: {
					id: ward.code,
					name: ward.name,
					detail: `Ward, ${entry[3]}`,
					ward,
				},
			});
	}
	return found
		.sort((a, b) => a.rank - b.rank)
		.slice(0, RESULTS)
		.map(({ result }) => result);
}
