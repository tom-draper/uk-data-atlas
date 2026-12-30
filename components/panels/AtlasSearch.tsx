"use client";
import {
	useCallback,
	useDeferredValue,
	useId,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
} from "react";
import type { PlaceIndex } from "@uk-data-atlas/catalogue/place-profile";
import { SearchIcon } from "@/components/navigation/icons";
import {
	atlasPlaces,
	councilPlace,
	searchAtlasPlaces,
	searchedWard,
	type AtlasPlace,
	type SearchedWard,
} from "@/lib/atlas/atlasPlaces";
import { useIsDark } from "@/lib/context/ThemeContext";
import { fetchAtlasPage } from "@/lib/data/atlasData";
import { useLocationPopulations } from "@/lib/data/useLocationPopulations";
import type { PostcodeAreas } from "@/lib/places/postcodeAreas";
import { parsePostcode, writtenPostcode } from "@/lib/places/postcodePages";
import { useDismiss } from "@/lib/ui/useDismiss";
import { formatCount } from "@/lib/utils/formatCount";
import { menuClass } from "./GlassBox";

/** Finds a place, ward or postcode and opens the map on it. */
export function AtlasSearch({
	selectedLocation,
	onLocationClick,
	onWardSearch,
	populations: fallbackPopulations,
	placeholder = "Search a place, ward or postcode",
	bare = false,
}: {
	selectedLocation: string;
	onLocationClick: (location: string) => void;
	onWardSearch: (ward: SearchedWard) => void;
	/** For data releases without the file of place populations. */
	populations?: Readonly<Record<string, number>>;
	placeholder?: string;
	/** Drawn without a box of its own. */
	bare?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const [notice, setNotice] = useState("");
	const [index, setIndex] = useState<PlaceIndex>();
	const indexRequest = useRef<Promise<PlaceIndex>>(undefined);
	const root = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const listId = useId();
	const isDark = useIsDark();
	const populations = useLocationPopulations() ?? fallbackPopulations;

	const close = useCallback(() => {
		setOpen(false);
		setQuery("");
		setNotice("");
		input.current?.blur();
	}, []);
	useDismiss(open, root, close);

	const loadIndex = () => {
		indexRequest.current ??= fetchAtlasPage<PlaceIndex>("places-index");
		indexRequest.current.then(setIndex).catch(() => {
			indexRequest.current = undefined;
		});
		return indexRequest.current;
	};

	const places = useMemo(() => atlasPlaces(populations), [populations]);
	const searched = useDeferredValue(query);
	const postcode = useMemo(() => {
		const parsed = parsePostcode(searched);
		return parsed && writtenPostcode(parsed);
	}, [searched]);
	const results = useMemo((): AtlasPlace[] => {
		if (!searched.trim()) return places;
		const found = searchAtlasPlaces(places, index, searched);
		return postcode && !found.length
			? [{ id: postcode, name: postcode, detail: "Postcode" }]
			: found;
	}, [places, index, searched, postcode]);

	const openPostcode = async (written: string) => {
		setNotice("Finding the postcode…");
		try {
			const response = await fetch(
				`/data/postcodes/${encodeURIComponent(written)}`,
			);
			if (response.status === 404)
				return setNotice(`${written} is not a postcode in use.`);
			if (!response.ok) throw new Error(response.statusText);
			const areas = (await response.json()) as PostcodeAreas;
			const names = areas.ward ? await loadIndex() : undefined;
			const entry = names?.areas.find(([code]) => code === areas.ward);
			const ward = entry && searchedWard(names!, entry);
			const place = councilPlace(areas.localAuthority);
			if (ward) onWardSearch(ward);
			else if (place) onLocationClick(place);
			else return setNotice(`The map has no place for ${written}.`);
			close();
		} catch {
			setNotice("That postcode could not be looked up. Try again.");
		}
	};

	const choose = (result: AtlasPlace | undefined) => {
		if (!result) return;
		if (result.ward) onWardSearch(result.ward);
		else if (result.place) onLocationClick(result.place);
		else return void openPostcode(result.id);
		close();
	};

	const move = (to: number) => {
		const next = Math.max(0, Math.min(to, results.length - 1));
		setActive(next);
		document
			.getElementById(`${listId}-${next}`)
			?.scrollIntoView({ block: "nearest" });
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "ArrowDown") move(active + 1);
		else if (event.key === "ArrowUp") move(active - 1);
		else if (event.key === "Enter") choose(results[active]);
		else return;
		event.preventDefault();
	};

	return (
		<div ref={root} className="relative min-w-0 flex-1">
			<label
				className={`flex h-9.5 items-center gap-2 ${
					bare
						? ""
						: `rounded-[9px] border px-2.5 transition-colors ${
								isDark
									? "border-white/12 bg-white/8 focus-within:border-white/30"
									: "border-slate-900/12 bg-white focus-within:border-slate-400"
							}`
				} ${isDark ? "text-gray-400" : "text-slate-500"}`}
			>
				<SearchIcon className="size-4.5 shrink-0" />
				<input
					ref={input}
					type="text"
					role="combobox"
					aria-label="Search places, wards and postcodes"
					aria-expanded={open}
					aria-controls={listId}
					aria-autocomplete="list"
					aria-activedescendant={
						open && results.length
							? `${listId}-${active}`
							: undefined
					}
					autoComplete="off"
					spellCheck={false}
					value={query}
					placeholder={placeholder}
					onFocus={() => {
						loadIndex();
						setActive(0);
						setOpen(true);
					}}
					onChange={(event) => {
						setQuery(event.target.value);
						setNotice("");
						setActive(0);
						setOpen(true);
					}}
					onKeyDown={onKeyDown}
					className={`min-w-0 flex-1 bg-transparent text-[13px] outline-none max-md:text-base ${isDark ? "text-gray-100 placeholder:text-gray-400" : "text-gray-800 placeholder:text-slate-500"}`}
				/>
			</label>
			{open && (
				<div
					className={`absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden ${menuClass(isDark)}`}
				>
					{notice || !results.length ? (
						<p
							role="status"
							className={`px-3 py-2.5 ${isDark ? "text-gray-400" : "text-slate-500"}`}
						>
							{notice ||
								(index
									? "Nothing matches that name."
									: "Loading places…")}
						</p>
					) : (
						<ul
							id={listId}
							role="listbox"
							aria-label="Places"
							className="scroll-container max-h-[50vh] overflow-y-auto p-1"
						>
							{results.map((result, position) => (
								<li
									key={result.id}
									id={`${listId}-${position}`}
									role="option"
									aria-selected={position === active}
									onPointerMove={() => setActive(position)}
									onClick={() => choose(result)}
									className={`flex cursor-pointer items-baseline gap-2 rounded-md px-2.5 py-1.5 max-md:py-2.5 ${
										position === active
											? isDark
												? "bg-white/10"
												: "bg-slate-100"
											: ""
									}`}
								>
									<span
										className={`max-w-[75%] shrink-0 truncate ${result.place === selectedLocation ? "font-semibold" : ""}`}
									>
										{result.name}
									</span>
									<span
										className={`truncate text-[11px] ${isDark ? "text-gray-400" : "text-slate-500"}`}
									>
										{result.detail}
									</span>
									{!!result.population && (
										<span
											className={`ml-auto shrink-0 text-[11px] tabular-nums ${isDark ? "text-gray-400" : "text-slate-500"}`}
										>
											{formatCount(result.population)}
										</span>
									)}
								</li>
							))}
						</ul>
					)}
				</div>
			)}
		</div>
	);
}
