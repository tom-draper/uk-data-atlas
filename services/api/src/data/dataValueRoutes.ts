import { publicSeriesMeasure } from "../dimensions/publicSeriesMeasure.ts";
import { requireGeography } from "../runtime/index.ts";
import { isCountryCode } from "../aggregation/aggregation";
import { aggregateValue } from "./dataAggregateRoutes";
import type { Measure, Series } from "@uk-data-atlas/measures";
import { CONTAINMENT_NOTE, countryOfCode } from "../coordinates/pointLookup";
import {
	findPostcode,
	POSTCODE_NOTE,
	postcodeInPlace,
	UNDECLARED_POSTCODE_ACCURACY,
} from "../places/postcodeRoutes";
import { postcodeLookupPoint } from "@uk-data-atlas/places/postcodes";
import {
	attemptSource,
	postcodeSources,
	sourceReleases,
	type SourceAttempt,
} from "./postcodeValue";
import { valueForPlace } from "./placeValue";
import { describeAttempt, describeCandidate } from "./placeResponses";
import type { RouteContext, RouteRequestFor } from "../runtime/index.ts";
import {
	envelope,
	invalidQuery,
	problem,
	type ApiResponse,
} from "../runtime/index.ts";

/** Add selected members to links that a caller can follow independently. */
const seriesHref = (href: string, series?: Series) => {
	if (!series) return href;
	const url = new URL(href, "http://localhost");
	for (const [dimension, member] of Object.entries(series.dimensions))
		url.searchParams.set(dimension, member);
	if (series.datasetId) url.searchParams.set("datasetId", series.datasetId);
	return url.pathname + url.search;
};

/** A measure's value for one named place, reporting each candidate meaning that was tried. */
export const handleDataValueRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
	series: selectedSeries,
	dispatch,
}: RouteRequestFor<
	| "places"
	| "releaseAreas"
	| "missingRequirement"
	| "area"
	| "crosswalk"
	| "indexedPathSteps"
	| "relationshipPath"
	| "boundaryRelease"
	| "hasAreaRelease"
	| "containingAreas"
	| "containingCodes"
	| "releaseGeometrySource"
	| "boundaryReleasesFor"
	| "areaCodes"
	| "countryIdentity"
	| "namedLocation"
	| "reconcileMembersForYear"
> & { context: { postcodes: RouteContext["postcodes"] } }):
	ApiResponse | undefined => {
	if (
		segments.length !== 4 ||
		segments[0] !== "v1" ||
		segments[1] !== "data" ||
		segments[3] !== "value"
	)
		return undefined;
	if (
		["release", "conversion", "aggregate"].some((key) =>
			parsedUrl.searchParams.has(key),
		)
	)
		return problem(
			422,
			"Operation Not Supported",
			"Select the source code year for a value. A geometry release does not convert or reassign observations.",
		);
	const { dataCatalog } = context;
	if (!dataCatalog) {
		return problem(
			503,
			"Catalogue Unavailable",
			"Build the data catalogue before answering for a place.",
		);
	}
	const measureId =
		selectedSeries?.catalogueMeasure.id ?? (segments[2] as string);
	const measure =
		selectedSeries?.catalogueMeasure ??
		dataCatalog.measures.find((candidate) => candidate.id === measureId);
	if (!measure) {
		return problem(
			404,
			"Not Found",
			`No published measure ${measureId}. GET /v1/measures lists them.`,
		);
	}
	const place = parsedUrl.searchParams.get("place")?.trim();
	const postcode = parsedUrl.searchParams.get("postcode")?.trim();
	if (place && postcode) {
		return invalidQuery("Give place or postcode, not both.");
	}
	// A place written as a unit postcode, or a postcode place reference from
	// /v1/places, is answered as that postcode.
	const postcodeText =
		postcode ??
		(place && postcodeInPlace(place)?.kind === "unit"
			? place.replace(/^postcode\//, "")
			: undefined);
	if (postcodeText)
		return postcodeValue(
			{
				context,
				releaseId,
				parsedUrl,
				segments,
				dispatch,
				series: selectedSeries,
			},
			measure,
			postcodeText,
		);
	if (!place) {
		return invalidQuery(
			"place or postcode is required: a place name such as North West, an area code, a place reference from /v1/places, or a unit postcode such as SW1A 1AA.",
		);
	}
	const unavailable =
		requireGeography(context.geographyResolver, "areas") ??
		requireGeography(context.geographyResolver, "places");
	if (unavailable) return unavailable;
	const period = parsedUrl.searchParams.get("period")?.trim() || undefined;
	const candidates = context.geographyResolver.places(place, 12);
	// Each candidate goes to the route that already serves its kind of
	// place, so the value and every refusal are exactly what that route
	// gives when called directly.
	const explicitAggregate =
		["crosswalk", "path", "from"].some((key) =>
			parsedUrl.searchParams.has(key),
		) ||
		(["geography", "codeYear", "datasetId"].some((key) =>
			parsedUrl.searchParams.has(key),
		) &&
			(candidates.some(
				(candidate) =>
					candidate.kind === "named-location" ||
					candidate.geography === "country",
			) ||
				place.startsWith("location/") ||
				isCountryCode(place.replace(/^country\//, "")) ||
				(parsedUrl.searchParams.has("geography") &&
					candidates.some(
						(candidate) =>
							candidate.geography !==
							parsedUrl.searchParams.get("geography"),
					))));
	if (explicitAggregate)
		return aggregateValue({
			context,
			releaseId,
			parsedUrl,
			segments,
			series: selectedSeries,
			dispatch,
		});
	const requestedGeography = parsedUrl.searchParams.get("geography");
	const requestedCodeYear = parsedUrl.searchParams.get("codeYear");
	const requestedDataset = parsedUrl.searchParams.get("datasetId");
	const outcome = valueForPlace(
		{ ...measure, id: segments[2] as string },
		candidates,
		period,
		(url, operation) => {
			if (operation === "series") return dispatch(url);
			const aggregateUrl = new URL(url, parsedUrl);
			return aggregateValue({
				context,
				releaseId,
				parsedUrl: aggregateUrl,
				segments: aggregateUrl.pathname.split("/").filter(Boolean),
				series: selectedSeries,
				dispatch,
			});
		},
		{
			geography: requestedGeography,
			codeYear: requestedCodeYear,
			datasetId: requestedDataset,
		},
	);
	if (outcome.outcome === "unavailable-source")
		return invalidQuery(
			`No published source matches geography=${requestedGeography ?? "any"}, codeYear=${requestedCodeYear ?? "any"}, datasetId=${requestedDataset ?? "any"}. GET /v1/measures/${segments[2]} lists the published partitions.`,
		);
	if (outcome.outcome === "unmatched") {
		return problem(
			404,
			"Unknown Place",
			`No place is called or coded "${place}". GET /v1/places?q= searches names, and matches the start of a name as well as the whole.`,
		);
	}
	if (outcome.outcome === "unserved") {
		return problem(
			422,
			"Place Not Served",
			`"${place}" matched ${outcome.attempts.length} place${outcome.attempts.length === 1 ? "" : "s"}, and ${segments[2]} answers none of them. Each candidate below says why.`,
			{
				code: "place_not_served",
				candidates: outcome.attempts.map(describeAttempt),
			},
		);
	}
	const { chosen, attempts, placeDefaulted } = outcome;
	const publicMeasure = publicSeriesMeasure(
		measure,
		selectedSeries,
		segments[2]!,
		dataCatalog,
		context.measureDimensions,
	);
	return {
		status: 200,
		body: envelope(releaseId, {
			measure: {
				id: publicMeasure.id,
				label: publicMeasure.label,
				...("seriesLabel" in publicMeasure
					? { seriesLabel: publicMeasure.seriesLabel }
					: {}),
				valueKind: publicMeasure.valueKind,
				unit: publicMeasure.unit,
			},
			question: {
				place,
				period: period ?? null,
				placeDefaulted,
			},
			answer: { ...chosen.answer, unit: measure.unit },
			place: describeCandidate(chosen.candidate),
			method: chosen.method,
			// The call that gives this answer directly, with its full
			// provenance, for a caller that wants to cite or repeat it.
			via: seriesHref(chosen.via, selectedSeries),
			otherMatches: attempts
				.filter((attempt) => attempt !== chosen)
				.map((attempt) => {
					const described = describeAttempt(attempt);
					return "via" in described
						? {
								...described,
								via: seriesHref(described.via, selectedSeries),
							}
						: described;
				}),
			note: [
				chosen.answer.periodDefaulted
					? `No period was given, so the latest published, ${chosen.answer.period}, was used.`
					: undefined,
				chosen.method === "aggregate"
					? "Summed from the local authorities the place is made of. The detailed value response at via lists any member codes of another vintage it passed over."
					: "The value as published for this area.",
				placeDefaulted
					? `The name matched several places with different answers, so ${chosen.candidate.geography} was used as the most likely match; the others are listed in otherMatches.`
					: undefined,
				attempts.length > 1
					? "The name matched other places, listed in otherMatches; any that cover the same ground as this one gave the same answer."
					: undefined,
			]
				.filter(Boolean)
				.join(" "),
		}),
	};
};

/**
 * A measure's value for the area its data was published for that contains a
 * postcode. One geography is read per request: the one asked for, or else the
 * finest the measure is published on, since that is the most local answer.
 */
const postcodeValue = (
	{
		context,
		releaseId,
		parsedUrl,
		segments,
		dispatch,
		series: selectedSeries,
	}: RouteRequestFor<
		| "places"
		| "releaseAreas"
		| "missingRequirement"
		| "area"
		| "crosswalk"
		| "indexedPathSteps"
		| "relationshipPath"
		| "boundaryRelease"
		| "hasAreaRelease"
		| "containingAreas"
		| "containingCodes"
		| "releaseGeometrySource"
		| "boundaryReleasesFor"
		| "areaCodes"
		| "countryIdentity"
		| "namedLocation"
		| "reconcileMembersForYear"
	> & { context: { postcodes: RouteContext["postcodes"] } },
	measure: Measure,
	postcodeText: string,
): ApiResponse => {
	const { measureCompatibilityInventory, geographyResolver } = context;
	if (!measureCompatibilityInventory) {
		return problem(
			503,
			"Catalogue Unavailable",
			"Build measure compatibility before answering for a postcode.",
		);
	}
	const found = findPostcode(context, postcodeText);
	if ("status" in found) return found;
	const { record, source: postcodeSource } = found;
	const period = parsedUrl.searchParams.get("period")?.trim() || undefined;
	const geography =
		parsedUrl.searchParams.get("geography")?.trim() || undefined;
	const boundaryYearText = parsedUrl.searchParams.get("codeYear");
	const boundaryYear =
		boundaryYearText === null ? undefined : Number(boundaryYearText);
	if (
		boundaryYear !== undefined &&
		(!/^\d{4}$/.test(boundaryYearText!) || !Number.isInteger(boundaryYear))
	) {
		return invalidQuery("codeYear must be a four-digit year.");
	}
	if (!record.centroid) {
		return problem(
			422,
			"Postcode Not Placed",
			`The ${postcodeSource.title} gives ${record.postcode} no grid reference, so it cannot be placed in any area.`,
		);
	}
	const sources = postcodeSources(measure, period, boundaryYear);
	const available = sources.map((source) => ({
		source,
		releases: sourceReleases(
			measureCompatibilityInventory,
			measure.id,
			source,
		),
	}));
	const askFor = (other: (typeof available)[number]) => {
		const query = new URLSearchParams({ postcode: record.postcode });
		if (period) query.set("period", period);
		query.set("geography", other.source.sourceGeography.type);
		return {
			geography: other.source.sourceGeography.type,
			boundaryYear: other.source.sourceGeography.boundaryYear,
			ask: seriesHref(
				`/v1/data/${encodeURIComponent(segments[2] as string)}/value?${query}`,
				selectedSeries,
			),
		};
	};
	// The finest geography holds the most areas in the release it is placed in.
	const areaCount = (entry: (typeof available)[number]) => {
		const release = entry.releases[0];
		return release
			? (geographyResolver.releaseAreas(
					entry.source.sourceGeography.type,
					release.boundaryRelease,
				)?.size ?? 0)
			: -1;
	};
	const published = [
		...new Set(
			measure.sources.map((source) => source.sourceGeography.type),
		),
	].join(", ");
	const requested = geography
		? available.filter(
				(entry) => entry.source.sourceGeography.type === geography,
			)
		: available;
	if (requested.length === 0) {
		return problem(
			422,
			"Place Not Served",
			geography
				? `${segments[2]} is not published for ${geography}${period ? ` in ${period}` : ""}${boundaryYear ? ` on ${boundaryYear} boundaries` : ""}; it is published for ${published}.`
				: `${segments[2]} has no source${period ? ` for ${period}` : ""}${boundaryYear ? ` on ${boundaryYear} boundaries` : ""}; GET /v1/measures/${segments[2]} lists its periods.`,
		);
	}
	// A source is only tried where it covers the postcode's country; the rest
	// are tried finest first, and a coarser one only when a finer cannot answer.
	const country = countryOfCode(record.country);
	const passedOver: Array<{
		geography: string;
		boundaryYear: number;
		reason: string;
	}> = [];
	const candidates = [...requested]
		.sort((left, right) => areaCount(right) - areaCount(left))
		.filter((entry) => {
			if (
				!country ||
				(entry.source.coverage.countries as string[]).includes(country)
			)
				return true;
			passedOver.push({
				...entry.source.sourceGeography,
				geography: entry.source.sourceGeography.type,
				reason: `${segments[2]} for ${entry.source.sourceGeography.type} covers ${entry.source.coverage.countries.join(", ")}, and ${record.postcode} is in ${country}.`,
			});
			return false;
		});
	const point = postcodeLookupPoint(record.centroid);
	let attempt: SourceAttempt | undefined;
	for (const candidate of candidates) {
		attempt = attemptSource(
			context,
			{ ...measure, id: segments[2] as string },
			candidate.source,
			candidate.releases,
			point,
			record.postcode,
			period,
			dispatch,
		);
		if (attempt.outcome !== "unserved") break;
		passedOver.push({
			...candidate.source.sourceGeography,
			geography: candidate.source.sourceGeography.type,
			reason: attempt.reason,
		});
	}
	const describePassed = passedOver.map(
		({ geography: passed, boundaryYear: year, reason }) => ({
			geography: passed,
			boundaryYear: year,
			reason,
		}),
	);
	if (!attempt || attempt.outcome === "unserved") {
		return problem(
			422,
			"Place Not Served",
			`No geography ${segments[2]} is published for (${published}) answers for ${record.postcode}. Each candidate below says why.`,
			{ code: "place_not_served", candidates: describePassed },
		);
	}
	const sourceGeography = attempt.source.sourceGeography;
	if (attempt.outcome === "ambiguous") {
		return problem(
			409,
			"Ambiguous Place",
			`${record.postcode}'s centroid lies on the boundary between ${attempt.choices.length} ${sourceGeography.type} areas that ${segments[2]} answers. Each choice carries its answer.`,
			{
				code: "ambiguous_place",
				choices: attempt.choices.map((entry) => ({
					area: entry.match.id,
					name: entry.match.name,
					answer: { ...entry.answer, unit: measure.unit },
					via: seriesHref(entry.via, selectedSeries),
				})),
			},
		);
	}
	const { match, answer, via, result, release } = attempt;
	const publicMeasure = context.dataCatalog
		? publicSeriesMeasure(
				measure,
				selectedSeries,
				segments[2]!,
				context.dataCatalog,
				context.measureDimensions,
			)
		: measure;
	const chosen = available.find((entry) => entry.source === attempt.source)!;
	return {
		status: 200,
		body: envelope(releaseId, {
			measure: {
				id: publicMeasure.id,
				label: publicMeasure.label,
				...("seriesLabel" in publicMeasure
					? { seriesLabel: publicMeasure.seriesLabel }
					: {}),
				valueKind: publicMeasure.valueKind,
				unit: publicMeasure.unit,
			},
			question: {
				postcode: record.postcode,
				period: period ?? null,
				geography: geography ?? null,
			},
			answer: { ...answer, unit: measure.unit },
			area: {
				id: match.id,
				geography: sourceGeography.type,
				code: match.code,
				name: match.name,
				boundaryYear: sourceGeography.boundaryYear,
				containment: match.containment,
				distanceToBoundaryM: match.distanceToBoundaryM,
				nearBoundary: match.nearBoundary,
				positionalToleranceM: result.positionalToleranceM,
			},
			method: "postcode-centroid-in-source-area",
			// The release the centroid was tested against, and how completely
			// it holds the codes the measure was published for.
			boundaryMatch: {
				boundaryRelease: release.boundaryRelease,
				status: release.status,
				matchedSourceShare: release.matchedSourceShare,
			},
			postcode: record,
			point,
			via: seriesHref(via, selectedSeries),
			otherGeographies: available
				.filter((entry) => entry !== chosen)
				.map(askFor),
			...(describePassed.length > 0
				? { passedOver: describePassed }
				: {}),
			...(record.centroid.positionalQuality.accuracyM === null
				? { caution: UNDECLARED_POSTCODE_ACCURACY }
				: {}),
			source: postcodeSource,
			note: [
				answer.periodDefaulted
					? `No period was given, so the latest published, ${answer.period}, was used.`
					: undefined,
				geography
					? undefined
					: `No geography was given, so the finest ${segments[2]} answers here, ${sourceGeography.type}, was used; otherGeographies lists the others${describePassed.length > 0 ? " and passedOver says why finer ones did not answer" : ""}.`,
				`The postcode was placed in ${sourceGeography.type} areas as drawn for the data's ${sourceGeography.boundaryYear} boundaries, not today's.`,
				match.nearBoundary
					? "The centroid lies near the area's edge, so a neighbouring area's value may be the right one for some addresses."
					: undefined,
				POSTCODE_NOTE,
				CONTAINMENT_NOTE,
			]
				.filter(Boolean)
				.join(" "),
		}),
	};
};
