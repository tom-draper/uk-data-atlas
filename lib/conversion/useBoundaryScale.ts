"use client";

import { useEffect, useMemo, useState } from "react";
import type { Dataset, Datasets, ItlBoundary } from "@lib/types";
import { regionalGdpKey } from "@uk-data-atlas/datasets";
import type { MapOptions } from "@/lib/types/mapOptions";
import {
	declaredDisplay,
	declaredMapView,
	declaredMeasure,
} from "@/lib/datasets/declared";
import { isCategoryDataset } from "@/lib/datasets/categories";
import {
	SCALE_GEOGRAPHIES,
	SCALE_TARGETS,
	conversionManifestsUrl,
	manifestKey,
	type ConversionManifest,
	type ConversionManifests,
	type ConvertedValues,
	type ScaleGeography,
	type ScaleNotch,
	type ScaleTarget,
} from "./types";

/** What the boundary scale control shows and what it can change. */
export type BoundaryScale = {
	/** The geography the dataset is published on. */
	published: ScaleGeography;
	/** The vintage of the published boundaries, where known. */
	publishedYear?: number;
	/** Other boundary sets with their own published data. */
	publishedAlternatives?: readonly ScaleGeography[];
	/** The geography chosen, drawn once its view has loaded. */
	current: ScaleGeography;
	/**
	 * Whether the chosen view is a conversion. A conversion can sit on the
	 * published geography, on a newer vintage of its boundaries.
	 */
	converted: boolean;
	/**
	 * Notches for the targets. One on the published geography is a newer
	 * vintage of the published boundaries.
	 */
	notches: ScaleNotch[];
	/** True while checking which conversions are available. */
	checkingAvailability?: boolean;
	/** True while a converted view is being fetched. */
	loading: boolean;
	/**
	 * The share of a drawn converted area's value that is estimated, 0 to 1.
	 * Undefined for an area the converted view has no value for, or while
	 * the published boundaries are drawn.
	 */
	estimatedShare?: (code: string) => number | undefined;
	/**
	 * Moves the map to a geography. `converted` is false for the published
	 * boundaries and defaults to true for any other geography.
	 */
	select: (geography: ScaleGeography, converted?: boolean) => void;
};

const isScaleGeography = (
	value: unknown,
): value is (typeof SCALE_GEOGRAPHIES)[number] =>
	SCALE_GEOGRAPHIES.includes(value as (typeof SCALE_GEOGRAPHIES)[number]);

const GDP_TIERS = ["itl1", "itl2", "itl3"] as const;

type Request = { dataset: string; measure: string; year: number | undefined };

const query = ({ measure, year }: Request) =>
	`measure=${encodeURIComponent(measure)}${year === undefined ? "" : `&year=${year}`}`;

/** Each dataset's precomputed manifests, read once per page. */
const MANIFESTS = new Map<string, Promise<ConversionManifests | null>>();

const manifestsOf = (dataset: string) => {
	let pending = MANIFESTS.get(dataset);
	if (!pending) {
		pending = fetch(conversionManifestsUrl(dataset))
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => {
				// Try again next time rather than keep a network failure.
				MANIFESTS.delete(dataset);
				return null;
			});
		MANIFESTS.set(dataset, pending);
	}
	return pending;
};

/**
 * The notches for a request: from the dataset's precomputed manifests, or,
 * for a measure or year they lack, from the server, which builds every
 * target's view to work them out.
 */
const notchesFor = async (
	request: Request,
	key: string,
	signal: AbortSignal,
): Promise<ScaleNotch[]> => {
	const file = await manifestsOf(request.dataset);
	const found = file?.manifests[manifestKey(request.measure, request.year)];
	if (found) return found.notches;
	const response = await fetch(`/data/converted/${key}`, { signal });
	const body = response.ok
		? ((await response.json()) as ConversionManifest)
		: null;
	return body?.notches ?? [];
};

/** Datasets the scale draws as election results, rebuilt from party votes. */
const ELECTION_TYPES: readonly string[] = [
	"local-election",
	"general-election",
];

/** Each area's winner: the party with the most converted votes. */
const winners = (records: ConvertedValues["records"]) =>
	Object.fromEntries(
		Object.entries(records).flatMap(([code, record]) => {
			const votes = (record as { partyVotes?: Record<string, number> })
				.partyVotes;
			if (!votes) return [];
			let best: string | null = null;
			for (const [party, count] of Object.entries(votes))
				if (best === null || count > votes[best]) best = party;
			return best === null ? [] : [[code, best]];
		}),
	);

type ReferendumVotes = {
	leave?: number;
	remain?: number;
	validVotes?: number;
};

/**
 * Converted referendum records with each answer's share of the valid votes.
 * The shares are not converted, as valid votes are published only as a
 * total, so they are rebuilt here from the converted votes.
 */
const withReferendumShares = (records: ConvertedValues["records"]) =>
	Object.fromEntries(
		Object.entries(records).map(([code, record]) => {
			const { leave, remain, validVotes } = record as ReferendumVotes;
			if (leave === undefined || remain === undefined)
				return [code, record];
			const valid = validVotes || leave + remain;
			return [
				code,
				{
					...record,
					pctLeave: (leave / valid) * 100,
					pctRemain: (remain / valid) * 100,
				},
			];
		}),
	);

/** Each area's referendum result: the answer with more converted votes. */
const referendumResults = (records: ConvertedValues["records"]) =>
	Object.fromEntries(
		Object.entries(records).map(([code, record]) => {
			const { leave, remain } = record as ReferendumVotes;
			return [
				code,
				leave === undefined || remain === undefined
					? null
					: leave > remain
						? "leave"
						: remain > leave
							? "remain"
							: null,
			];
		}),
	);

/** Each area's largest category, read from its groups' counts. */
const largest = (records: ConvertedValues["records"]) =>
	Object.fromEntries(
		Object.entries(records).flatMap(([code, record]) => {
			let best: string | null = null;
			let most = -1;
			for (const group of Object.values(record))
				if (group && typeof group === "object")
					for (const [name, entry] of Object.entries(group)) {
						const count = (entry as { population?: unknown })
							?.population;
						if (typeof count === "number" && count > most) {
							most = count;
							best = name;
						}
					}
			return best === null ? [] : [[code, best]];
		}),
	);

/**
 * The map measure or view drawn, for a dataset with a declared display,
 * declared map views (population), election results, or categories.
 */
const drawnMeasure = (
	type: string,
	options: MapOptions,
	view: string | undefined,
): string | undefined => {
	if (ELECTION_TYPES.includes(type)) return "results";
	if (type === "brexit") return "referendum";
	if (isCategoryDataset(type)) return "categories";
	const display = declaredDisplay(type);
	// Records reached through another geography's lookup cannot be swapped
	// for converted ones keyed by area.
	if (display)
		return display.recordsVia
			? undefined
			: declaredMeasure(type, options)?.id;
	return declaredMapView(type, view)?.id;
};

/** The scale's request for a declared dataset, if its boundaries can be moved. */
const requestFor = (
	dataset: Dataset | null,
	options: MapOptions,
	view: string | undefined,
): (Request & { published: ScaleGeography }) | null => {
	if (
		!dataset ||
		dataset.type === "network" ||
		dataset.type === "custom" ||
		dataset.type === "regional-gdp"
	)
		return null;
	if (!isScaleGeography(dataset.boundaryType)) return null;
	const measure = drawnMeasure(dataset.type, options, view);
	if (!measure) return null;
	const year = Number(dataset.year);
	return {
		dataset: dataset.type,
		measure,
		year: Number.isFinite(year) ? year : undefined,
		published: dataset.boundaryType,
	};
};

/**
 * Moves a declared dataset's map measure onto another boundary set. Returns
 * the dataset to draw, which is the given one until a converted view is
 * chosen and loaded, and the scale control's state.
 */
export function useBoundaryScale(
	dataset: Dataset | null,
	options: MapOptions,
	/** The active map view, for a dataset drawn by declared map views. */
	view?: string,
	regionalGdpDatasets?: Datasets["regional-gdp"],
): { dataset: Dataset | null; scale: BoundaryScale | null } {
	const request = requestFor(dataset, options, view);
	const key = request ? `${request.dataset}?${query(request)}` : null;
	const [manifest, setManifest] = useState<{
		key: string;
		notches: ScaleNotch[];
	} | null>(null);
	// The chosen geography is kept per dataset, so moving the year or the
	// measure keeps the map on it wherever the new request can reach it.
	const [target, setTarget] = useState<{
		dataset: string;
		geography: ScaleTarget;
	} | null>(null);
	const [gdpTarget, setGdpTarget] = useState<{
		datasetId: string;
		tier: ItlBoundary;
	} | null>(null);
	const [converted, setConverted] = useState<{
		/** The dataset the view belongs to. */
		base: string;
		key: string;
		values: ConvertedValues;
	} | null>(null);

	const requestDataset = request?.dataset;
	const requestMeasure = request?.measure;
	const requestYear = request?.year;
	useEffect(() => {
		if (!key || !requestDataset || !requestMeasure) return;
		const controller = new AbortController();
		notchesFor(
			{
				dataset: requestDataset,
				measure: requestMeasure,
				year: requestYear,
			},
			key,
			controller.signal,
		)
			.then((notches) => {
				if (!controller.signal.aborted) setManifest({ key, notches });
			})
			.catch(() => {
				if (!controller.signal.aborted)
					setManifest({ key, notches: [] });
			});
		return () => controller.abort();
	}, [key, requestDataset, requestMeasure, requestYear]);

	const published = request?.published;
	const publishedYear =
		dataset && "boundaryYear" in dataset
			? (dataset.boundaryYear as number | undefined)
			: undefined;
	// A conversion onto the published geography is offered only where the
	// target is a newer vintage than the boundaries the data was drawn on.
	const notches = useMemo(
		() =>
			manifest?.key === key
				? manifest.notches.filter(
						(notch) =>
							notch.geography !== published ||
							(publishedYear !== undefined &&
								SCALE_TARGETS[notch.geography].boundaryYear !==
									publishedYear),
					)
				: null,
		[manifest, key, published, publishedYear],
	);

	const datasetType = request?.dataset;
	const wanted =
		datasetType && target?.dataset === datasetType
			? target.geography
			: null;
	const chosen =
		wanted &&
		notches?.some(
			(notch) =>
				notch.geography === wanted && notch.state !== "unavailable",
		)
			? wanted
			: null;
	// The wanted geography's availability for this request is not yet known.
	const waiting = wanted !== null && notches === null;
	const viewKey = key && chosen ? `${key}&geography=${chosen}` : null;

	useEffect(() => {
		if (!datasetType || !viewKey) return;
		const base = datasetType;
		const controller = new AbortController();
		fetch(`/data/converted/${viewKey}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: ConvertedValues | null) => {
				if (controller.signal.aborted) return;
				if (body) setConverted({ base, key: viewKey, values: body });
				else setTarget(null);
			})
			.catch(() => {
				if (!controller.signal.aborted) setTarget(null);
			});
		return () => controller.abort();
	}, [datasetType, viewKey]);

	const values = converted?.key === viewKey ? converted.values : null;
	// While the next converted view loads, keep drawing the last one of the
	// same dataset rather than dropping back to the published boundaries.
	const shown =
		values ??
		((viewKey !== null || waiting) &&
		converted &&
		converted.base === datasetType
			? converted.values
			: null);
	const drawn = useMemo(
		() =>
			dataset && shown
				? ({
						...dataset,
						boundaryType: shown.geography,
						boundaryYear: shown.boundaryYear,
						data: shown.records,
						// Lets the colour range follow counts summed onto
						// larger or smaller areas.
						...(shown.sums && { summedFields: shown.sums }),
						...(ELECTION_TYPES.includes(dataset.type) && {
							results: winners(shown.records),
						}),
						...(isCategoryDataset(dataset.type) && {
							results: largest(shown.records),
						}),
						...(dataset.type === "brexit" && {
							data: withReferendumShares(shown.records),
							results: referendumResults(shown.records),
						}),
					} as Dataset)
				: dataset,
		[dataset, shown],
	);

	const regionalGdp = dataset?.type === "regional-gdp" ? dataset : null;
	const drawnGdp =
		regionalGdp && gdpTarget?.datasetId === regionalGdp.id
			? regionalGdpDatasets?.[
					regionalGdpKey(gdpTarget.tier, regionalGdp.year)
				]
			: null;
	// Keep the map's chart identity when swapping to another published tier.
	const drawnGdpDataset = useMemo(
		() =>
			drawnGdp && regionalGdp
				? { ...drawnGdp, id: regionalGdp.id }
				: null,
		[drawnGdp, regionalGdp],
	);
	// The constituency estimates publish only vote shares, which cannot be
	// regrouped, so they stay on the boundaries they were published on.
	const referendumBoundary =
		dataset?.type === "brexit-constituency" ? dataset.boundaryType : null;
	const scale = useMemo<BoundaryScale | null>(() => {
		if (regionalGdp) {
			const publishedAlternatives = GDP_TIERS.filter(
				(tier) =>
					tier !== regionalGdp.boundaryType &&
					regionalGdpDatasets?.[
						regionalGdpKey(tier, regionalGdp.year)
					],
			);
			return {
				published: regionalGdp.boundaryType,
				publishedAlternatives,
				current: drawnGdp?.boundaryType ?? regionalGdp.boundaryType,
				converted: false,
				notches: [],
				loading: false,
				select: (geography) => {
					const tier = publishedAlternatives.find(
						(alternative) => alternative === geography,
					);
					setGdpTarget(
						tier ? { datasetId: regionalGdp.id, tier } : null,
					);
				},
			};
		}
		if (referendumBoundary)
			return {
				published: referendumBoundary,
				current: referendumBoundary,
				converted: false,
				notches: SCALE_GEOGRAPHIES.filter(
					(geography) => geography !== referendumBoundary,
				).map((geography) => ({
					geography,
					state: "unavailable",
					reason: "This dataset is only available on its published boundaries.",
				})),
				loading: false,
				select: () => {},
			};
		if (!published || !key || !datasetType) return null;
		// The published geography is known before the conversion request settles.
		return {
			published,
			publishedYear,
			current: chosen ?? (waiting ? wanted : published),
			converted: chosen !== null || waiting,
			notches: notches ?? [],
			checkingAvailability: notches === null,
			loading: waiting || (viewKey !== null && values === null),
			estimatedShare: shown
				? (code) =>
						code in shown.records
							? (shown.estimated[code] ?? 0)
							: undefined
				: undefined,
			select: (geography, converted = geography !== published) =>
				setTarget(
					!converted ||
						!notches?.some(
							(notch) =>
								notch.geography === geography &&
								notch.state !== "unavailable",
						)
						? null
						: {
								dataset: datasetType,
								geography: geography as ScaleTarget,
							},
				),
		};
	}, [
		key,
		published,
		publishedYear,
		notches,
		values,
		shown,
		viewKey,
		chosen,
		wanted,
		waiting,
		datasetType,
		referendumBoundary,
		regionalGdp,
		regionalGdpDatasets,
		drawnGdp,
	]);

	return { dataset: drawnGdpDataset ?? drawn, scale };
}
