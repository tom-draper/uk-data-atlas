"use client";

import { useEffect, useMemo, useState } from "react";
import type { Dataset } from "@lib/types";
import type { MapOptions } from "@/lib/types/mapOptions";
import { declaredDisplay, declaredMeasure } from "@/lib/datasets/declared";
import {
	SCALE_GEOGRAPHIES,
	type ConversionManifest,
	type ConvertedValues,
	type ScaleGeography,
	type ScaleNotch,
	type ScaleTarget,
} from "./types";

/** What the boundary scale control shows and what it can change. */
export type BoundaryScale = {
	/** The geography the dataset is published on. */
	published: ScaleGeography;
	/** The geography chosen, drawn once its view has loaded. */
	current: ScaleGeography;
	notches: ScaleNotch[];
	/** True while a converted view is being fetched. */
	loading: boolean;
	select: (geography: ScaleGeography) => void;
};

const isScaleGeography = (value: unknown): value is ScaleGeography =>
	SCALE_GEOGRAPHIES.includes(value as ScaleGeography);

type Request = { dataset: string; measure: string; year: number | undefined };

const query = ({ measure, year }: Request) =>
	`measure=${encodeURIComponent(measure)}${year === undefined ? "" : `&year=${year}`}`;

/** The scale's request for a declared dataset, if its boundaries can be moved. */
const requestFor = (
	dataset: Dataset | null,
	options: MapOptions,
): (Request & { published: ScaleGeography }) | null => {
	if (!dataset || dataset.type === "network" || dataset.type === "custom")
		return null;
	const display = declaredDisplay(dataset.type);
	// Records reached through another geography's lookup cannot be swapped
	// for converted ones keyed by area.
	if (!display || display.recordsVia) return null;
	if (!isScaleGeography(dataset.boundaryType)) return null;
	const measure = declaredMeasure(dataset.type, options);
	if (!measure) return null;
	const year = Number(dataset.year);
	return {
		dataset: dataset.type,
		measure: measure.id,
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
): { dataset: Dataset | null; scale: BoundaryScale | null } {
	const request = requestFor(dataset, options);
	const key = request ? `${request.dataset}?${query(request)}` : null;
	const [manifest, setManifest] = useState<{
		key: string;
		notches: ScaleNotch[];
	} | null>(null);
	const [target, setTarget] = useState<{
		key: string;
		geography: ScaleTarget;
	} | null>(null);
	const [converted, setConverted] = useState<{
		key: string;
		values: ConvertedValues;
	} | null>(null);

	useEffect(() => {
		if (!key) return;
		const controller = new AbortController();
		fetch(`/data/converted/${key}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: ConversionManifest | null) =>
				setManifest({ key, notches: body?.notches ?? [] }),
			)
			.catch(() => {
				if (!controller.signal.aborted)
					setManifest({ key, notches: [] });
			});
		return () => controller.abort();
	}, [key]);

	const chosen = target?.key === key ? target.geography : null;
	const viewKey = key && chosen ? `${key}&geography=${chosen}` : null;

	useEffect(() => {
		if (!viewKey) return;
		const controller = new AbortController();
		fetch(`/data/converted/${viewKey}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: ConvertedValues | null) => {
				if (body) setConverted({ key: viewKey, values: body });
				else setTarget(null);
			})
			.catch(() => {
				if (!controller.signal.aborted) setTarget(null);
			});
		return () => controller.abort();
	}, [viewKey]);

	const values = converted?.key === viewKey ? converted.values : null;
	const drawn = useMemo(
		() =>
			dataset && values
				? ({
						...dataset,
						boundaryType: values.geography,
						boundaryYear: values.boundaryYear,
						data: values.records,
					} as Dataset)
				: dataset,
		[dataset, values],
	);

	const notches = manifest?.key === key ? manifest.notches : null;
	const published = request?.published;
	const scale = useMemo<BoundaryScale | null>(() => {
		if (!published || !key || !notches) return null;
		if (!notches.some((notch) => notch.state !== "unavailable"))
			return null;
		return {
			published,
			current: chosen ?? published,
			notches,
			loading: viewKey !== null && values === null,
			select: (geography) =>
				setTarget(
					geography === published ||
						!notches.some(
							(notch) =>
								notch.geography === geography &&
								notch.state !== "unavailable",
						)
						? null
						: { key, geography: geography as ScaleTarget },
				),
		};
	}, [key, published, notches, values, viewKey, chosen]);

	return { dataset: drawn, scale };
}
