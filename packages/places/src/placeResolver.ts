import { normalisePlaceName, type NameMatch } from "@uk-data-atlas/geography";
import { memberCodesAt } from "./namedLocations.ts";
import { atEach, findSorted, lowerBound } from "@uk-data-atlas/atlas-db/search";
import {
	AREA_CODE,
	placeReference,
	type CompiledPlace,
	type CompiledPlaceLabel,
	type PlaceIndex,
} from "./placeIndex.ts";

/**
 * Turning a name someone typed into the places it could mean.
 *
 * A place name is rarely one area. "Manchester" is a local authority, a county
 * and unitary authority, a travel to work area, a major town, an ITL3 region
 * and a community safety partnership, and a curated named location besides;
 * "Newport" is thirteen different codes across Wales, the Isle of Wight and
 * Shropshire. So this returns candidates, each saying what kind of place it is,
 * and never picks one. Choosing is the caller's, or the job of something that
 * knows what the caller wants the place for.
 */

export type PlaceMatch = NameMatch;

export type PlaceCandidate = {
	/**
	 * A reference that does not depend on a release: `localAuthority/E08000003`
	 * for an area, `location/north-west` for a curated location.
	 */
	place: string;
	kind: "area" | "named-location";
	name: string;
	geography: string;
	code: string;
	match: PlaceMatch;
	/** The label that matched, which may be an alias rather than the name. */
	matchedLabel: string;
	/** Releases carrying this code, newest first. Empty for a named location. */
	boundaryReleases: string[];
	/** For a named location, its curated member codes. */
	memberCodes?: string[];
	/** Dated membership assertions for a named location. */
	memberAssertions?: Array<{
		code: string;
		validity: { from: string | null; to: string | null };
	}>;
	/** The geography of a named location's curated member codes. */
	memberGeography?: string;
	/** Definition provenance for a named location. */
	definitionRevision?: number;
	validity?: { from: string | null; to: string | null };
};

/**
 * The order candidates of equal match are listed in. It is a presentation
 * choice, made so the headline geographies people usually mean come before
 * wards and parishes that happen to share a name, and it asserts nothing about
 * which is correct.
 */
const GEOGRAPHY_ORDER = [
	"country",
	"region",
	"named-location",
	"combinedAuthority",
	"localEnterprisePartnership",
	"countyAndUnitaryAuthority",
	"localAuthority",
	"majorTownAndCity",
	"builtUpArea",
	"constituency",
	"seneddConstituency",
	"scottishParliamentaryConstituency",
	"seneddElectoralRegion",
	"scottishParliamentaryRegion",
	"policeForceArea",
	"fireAndRescueAuthority",
	"integratedCareBoard",
	"subIntegratedCareBoardLocation",
	"clinicalCommissioningGroup",
	"nhsEnglandRegion",
	"localHealthBoard",
	"scottishHealthBoard",
	"healthAndSocialCarePartnership",
	"nationalPark",
	"localPlanningAuthority",
	"communitySafetyPartnership",
	"travelToWorkArea",
	"itl1",
	"itl2",
	"itl3",
	"ward",
	"countyElectoralDivision",
	"districtElectoralArea",
	"londonAssemblyConstituency",
	"parish",
	"msoa",
	"lsoa",
	"outputArea",
	"intermediateZone",
	"dataZone",
	"superOutputArea",
];

const geographyRank = (geography: string) => {
	const index = GEOGRAPHY_ORDER.indexOf(geography);
	return index === -1 ? GEOGRAPHY_ORDER.length : index;
};

const MATCH_RANK: Record<PlaceMatch, number> = {
	exact: 0,
	"exact-without-title": 0,
	prefix: 1,
};

/**
 * The published preference order for a name which means several places.
 * A data answer uses the same order as place search when it has to choose a
 * useful default, and still reports every other match.
 */
export const comparePlaceCandidates = (
	left: PlaceCandidate,
	right: PlaceCandidate,
) =>
	MATCH_RANK[left.match] - MATCH_RANK[right.match] ||
	geographyRank(left.geography) - geographyRank(right.geography) ||
	left.name.localeCompare(right.name) ||
	left.code.localeCompare(right.code);

/** A release-independent place reference, split, or undefined if malformed. */
export const parsePlaceReference = (
	reference: string,
):
	| { kind: "area" | "named-location"; geography: string; code: string }
	| undefined => {
	const match = /^([A-Za-z0-9]+)\/([A-Za-z0-9-]+)$/.exec(reference);
	if (!match) return undefined;
	const [, head, code] = match as unknown as [string, string, string];
	return head === "location"
		? { kind: "named-location", geography: "named-location", code }
		: { kind: "area", geography: head, code };
};

const toCandidate = (
	index: PlaceIndex,
	place: CompiledPlace,
	match: PlaceMatch,
	matchedLabel?: string,
	asOf?: string,
): PlaceCandidate => {
	const memberCodes = place.memberCodes
		? memberCodesAt(
				place.memberCodes,
				place.memberAssertions,
				place.validity ?? { from: null, to: null },
				asOf,
			)
		: undefined;
	return {
		place: place.place,
		kind: place.kind,
		name: place.name,
		geography: place.geography,
		code: place.code,
		match,
		matchedLabel: matchedLabel ?? place.name,
		boundaryReleases: place.boundaryReleases.map(
			(release) => index.releases[release]!,
		),
		...(memberCodes ? { memberCodes } : {}),
		...(place.memberAssertions
			? { memberAssertions: place.memberAssertions }
			: {}),
		...(place.memberGeography
			? { memberGeography: place.memberGeography }
			: {}),
		...(place.definitionRevision
			? { definitionRevision: place.definitionRevision }
			: {}),
		...(place.validity ? { validity: place.validity } : {}),
	};
};

/**
 * Every place the query could mean, best first.
 *
 * A release-independent reference or a bare area code is looked up directly.
 * Otherwise names are matched exactly, then with an administrative title set
 * aside, and only when those leave room, by prefix. Candidates that are the
 * same place reached through several labels are returned once, keeping the
 * best match.
 */
export const resolvePlaces = (
	index: PlaceIndex,
	query: string,
	limit = 10,
	asOf?: string,
): PlaceCandidate[] => {
	const trimmed = query.trim();
	if (!trimmed) return [];

	const reference = parsePlaceReference(trimmed);
	if (reference) {
		const position = findSorted(
			index.places,
			placeReference(reference.kind, reference.geography, reference.code),
			(place) => place.place,
		);
		if (position !== -1)
			return [
				toCandidate(
					index,
					index.places.at(position)!,
					"exact",
					trimmed,
					asOf,
				),
			];
	}

	// Each place's best match, read in one go once all are found.
	const found = new Map<number, { match: PlaceMatch; label?: string }>();
	const consider = (position: number, match: PlaceMatch, label?: string) => {
		const existing = found.get(position);
		if (existing && MATCH_RANK[existing.match] <= MATCH_RANK[match]) return;
		found.set(position, { match, label });
	};
	const considerLabels = (
		labels: CompiledPlaceLabel[],
		match: (viaTitle: 0 | 1) => PlaceMatch,
	) => {
		for (const [position, viaTitle, label] of labels) {
			consider(position, match(viaTitle), label);
		}
	};

	// A bare code is a place too: E08000003 is Manchester in every geography
	// that carries the code.
	const code = trimmed.toUpperCase();
	if (AREA_CODE.test(code)) {
		const at = findSorted(index.codes, code);
		for (const position of at === -1 ? [] : index.codePlaces.at(at)!) {
			consider(position, "exact", code);
		}
	}

	const normalised = normalisePlaceName(trimmed);
	const exact = findSorted(index.names, normalised);
	if (exact !== -1) {
		considerLabels(index.labels.at(exact)!, (viaTitle) =>
			viaTitle ? "exact-without-title" : "exact",
		);
	}

	if (found.size < limit && normalised.length >= 3) {
		for (
			let position = lowerBound(index.names, normalised);
			position < index.names.length &&
			index.names.at(position)!.startsWith(normalised);
			position += 1
		) {
			if (position === exact) continue;
			considerLabels(index.labels.at(position)!, () => "prefix");
		}
	}

	const places = atEach(index.places, [...found.keys()]);
	return [...found.values()]
		.map(({ match, label }, at) =>
			toCandidate(index, places[at]!, match, label, asOf),
		)
		.sort(comparePlaceCandidates)
		.slice(0, limit);
};
