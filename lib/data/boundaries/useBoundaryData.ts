// hooks/useBoundaryData.ts
import {
	startTransition,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { BoundaryData } from "@lib/types";
import { BOUNDARY_CATALOG, type BoundaryType } from "./catalog";
import {
	isBoundaryPropertyRegionType,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import {
	boundaryPropertyRegionsFor,
	EMPTY_BOUNDARY_DATA,
	fetchBoundaryPropertyGroup,
	fetchWholeReleases,
} from "./propertyLoader";
import {
	boundaryCoverageToLoad,
	completedBoundaryTypes,
	mergeBoundaryGroups,
	type BoundaryCoverage,
} from "./loadState";
import {
	seedBoundaryMappings,
	type BoundaryMappingTarget,
} from "./mappingSeeder";
import { extractWardCodes } from "./wardCodes";
import { requiredBoundaryKey } from "../../datasets/boundaryRequirements";
import {
	fetchConstituencyLadOverlaps,
	type ConstituencyLadOverlaps,
} from "./constituencyLadOverlaps";
import { fetchLsoaToLad } from "./lsoaLadMappings";
import { getCachedFilteredBoundaryData } from "./locationFilter";
import {
	DEFAULT_VISIBILITY,
	getVisibilitySnapshot,
	subscribeVisibility,
} from "../../context/ChartVisibilityContext";

/**
 * Hook to load and filter boundary data
 * Now accepts the full codeMapper from useCodeMapper()
 */
export function useBoundaryData(
	activeBoundaryType?: BoundaryType,
	selectedLocation?: string,
	codeMapper?: BoundaryMappingTarget,
) {
	const [rawData, setRawData] = useState<BoundaryData>(EMPTY_BOUNDARY_DATA);
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState<Error | null>(null);
	const [constituencyLadOverlaps, setConstituencyLadOverlaps] =
		useState<ConstituencyLadOverlaps | null>(null);
	const [lsoaToLadByYear, setLsoaToLadByYear] = useState<Record<
		number,
		Record<string, string>
	> | null>(null);

	// Kept separately because filtering is memoized independently of loading.
	const getLadForWard = codeMapper?.getLadForWard;

	// Only the geographies the visible charts can actually aggregate against,
	// rather than every boundary the catalogue serves. Subscribed rather than
	// read once, so enabling a chart loads what it needs.
	const visibility = useSyncExternalStore(
		subscribeVisibility,
		getVisibilitySnapshot,
		() => DEFAULT_VISIBILITY,
	);
	// Keyed by value so a dataset switch onto an already-required geography
	// does not re-run the load and flash every chart back to its placeholder.
	const requiredKey = requiredBoundaryKey(visibility, [activeBoundaryType]);
	const requiredTypes = useMemo(
		() => (requiredKey ? (requiredKey.split(",") as BoundaryType[]) : []),
		[requiredKey],
	);
	// Ward and LSOA properties are read only for the regions the location
	// falls in. Keyed by value, so moving between places in the same regions
	// does not re-run the load.
	const regionsKey = boundaryPropertyRegionsFor(selectedLocation)?.join(",");
	const regions = useMemo(
		() => (regionsKey ? (regionsKey.split(",") as RegionChunkKey[]) : null),
		[regionsKey],
	);
	const coverage = useRef(new Map<BoundaryType, BoundaryCoverage>());
	const lastInputs = useRef<{
		requiredTypes: BoundaryType[];
		codeMapper?: BoundaryMappingTarget;
	} | null>(null);

	useEffect(() => {
		let mounted = true;

		const loadBoundaries = () => {
			// Fetch only what is newly required; anything already held stays.
			const plans = requiredTypes.flatMap((type) => {
				const load = boundaryCoverageToLoad(
					coverage.current.get(type),
					isBoundaryPropertyRegionType(type) ? regions : null,
				);
				return load ? [[type, load] as const] : [];
			});
			// A location the held regions already cover needs no load at all,
			// so its charts redraw from what is held rather than a placeholder.
			const sameInputs =
				lastInputs.current?.requiredTypes === requiredTypes &&
				lastInputs.current.codeMapper === codeMapper;
			lastInputs.current = { requiredTypes, codeMapper };
			if (sameInputs && plans.length === 0) {
				setIsLoading(false);
				return;
			}

			setIsLoading(true);
			setError(null);

			const precompiledMappings = codeMapper
				? seedBoundaryMappings(codeMapper)
				: Promise.resolve(false);

			const wanted = requiredTypes;
			const overlaps = wanted.includes("constituency")
				? fetchConstituencyLadOverlaps().catch((error) => {
						console.warn(
							"[boundaries] Falling back to constituency bbox filtering:",
							error,
						);
						return null;
					})
				: Promise.resolve(null);
			const lsoaMappings = wanted.includes("lsoa")
				? Promise.all(
						Object.keys(BOUNDARY_CATALOG.lsoa.vintages).map(
							async (year) =>
								[
									Number(year),
									await fetchLsoaToLad(Number(year)),
								] as const,
						),
					)
						.then((entries) => Object.fromEntries(entries))
						.catch((error) => {
							console.warn(
								"[boundaries] Falling back to LSOA bbox filtering:",
								error,
							);
							return null;
						})
				: Promise.resolve(null);

			Promise.all([
				precompiledMappings,
				Promise.all(
					plans.map(async ([type, load]) => {
						const byRegion = load === "all" ? null : load;
						const group = await fetchBoundaryPropertyGroup(
							type,
							byRegion,
						);
						// Without its lookup the LSOA filter falls back to
						// extents, which only the whole releases hold.
						if (type === "lsoa" && !(await lsoaMappings))
							return [
								type,
								await fetchWholeReleases(type),
								"all",
							] as const;
						return [type, group, byRegion ?? "all"] as const;
					}),
				),
				overlaps,
				lsoaMappings,
			])
				.then(([, loads, loadedOverlaps, loadedLsoaMappings]) => {
					if (!mounted) return;
					if (loadedOverlaps)
						setConstituencyLadOverlaps(loadedOverlaps);
					if (loadedLsoaMappings)
						setLsoaToLadByYear(loadedLsoaMappings);

					const groups = loads.map(
						([type, group]) => [type, group] as const,
					);
					const completed = new Set(completedBoundaryTypes(groups));
					for (const [type, , covered] of loads)
						if (completed.has(type))
							coverage.current.set(type, covered);

					// Whatever did load is still worth drawing, so keep it and
					// report the gaps alongside rather than instead.
					const failures = groups.flatMap(
						([, { failures: groupFailures }]) => groupFailures,
					);
					if (failures.length > 0) {
						setError(new Error(failures.join("; ")));
					}

					startTransition(() => {
						setRawData((previous) =>
							mergeBoundaryGroups(previous, groups),
						);
						setIsLoading(false);
					});
				})
				.catch((err) => {
					if (mounted) {
						setError(
							err instanceof Error
								? err
								: new Error("Failed to load boundaries"),
						);
						setIsLoading(false);
					}
				});
		};

		loadBoundaries();

		return () => {
			mounted = false;
		};
	}, [requiredTypes, codeMapper, regions]);

	const loc = selectedLocation || null;

	const filteredData = useMemo<BoundaryData>(() => {
		if (isLoading) return EMPTY_BOUNDARY_DATA;
		return getCachedFilteredBoundaryData(rawData, loc, {
			relations: { getLadForWard },
			constituencyLadOverlaps,
			lsoaToLadByYear,
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [rawData, loc, constituencyLadOverlaps, lsoaToLadByYear]);

	const wardCodes = useMemo(
		() => extractWardCodes(rawData, isLoading),
		[rawData, isLoading],
	);

	return {
		boundaryData: filteredData,
		wardCodes,
		constituencyLadOverlaps,
		isLoading,
		error,
	};
}
