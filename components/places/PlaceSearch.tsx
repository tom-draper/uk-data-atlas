"use client";

import { SearchIcon } from "@/components/navigation/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchAtlasPage } from "@/lib/data/atlasData";
import { placeKindName } from "@/lib/places/labels";
import { postcodePages } from "@/lib/places/postcodePages";
import { searchPlaces } from "@/lib/places/search";
import type {
	PlaceIndex,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";

/**
 * Find any place by code or name. The index is fetched on first focus, so
 * the page costs nothing until someone searches.
 */
export default function PlaceSearch({
	autoFocus = false,
}: {
	autoFocus?: boolean;
}) {
	const router = useRouter();
	const [index, setIndex] = useState<PlaceIndex>();
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const loading = useRef(false);

	const load = () => {
		if (loading.current) return;
		loading.current = true;
		void fetchAtlasPage<PlaceIndex>("places-index")
			.then(setIndex)
			.catch(() => {
				loading.current = false;
			});
	};
	useEffect(() => {
		if (autoFocus) load();
	}, [autoFocus]);

	const results = useMemo(
		() => (index ? searchPlaces(index, query) : []),
		[index, query],
	);
	const postcodes = results.length === 0 ? postcodePages(query) : [];
	const open = (entry: PlaceIndexEntry | undefined) => {
		if (entry) router.push(`/places/${entry[0]}`);
		else if (postcodes[active]) router.push(postcodes[active].href);
	};

	return (
		<div className="relative">
			<label className="flex items-center gap-3 rounded-lg border border-slate-900/10 bg-white px-4 py-3 shadow-sm focus-within:border-slate-400">
				<SearchIcon className="h-5 w-5 shrink-0 text-slate-400" />
				<span className="sr-only">Search places</span>
				<input
					type="search"
					value={query}
					autoFocus={autoFocus}
					onFocus={load}
					onChange={(event) => {
						setQuery(event.target.value);
						setActive(0);
					}}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown")
							setActive((value) =>
								Math.min(
									value + 1,
									Math.max(results.length, postcodes.length) -
										1,
								),
							);
						else if (event.key === "ArrowUp")
							setActive((value) => Math.max(value - 1, 0));
						else if (event.key === "Enter") open(results[active]);
						else return;
						event.preventDefault();
					}}
					placeholder="A name like Greater Manchester, a code or a postcode"
					className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400"
					role="combobox"
					aria-expanded={results.length > 0}
					aria-controls="place-results"
					aria-autocomplete="list"
				/>
			</label>
			{query.trim() && (
				<div
					id="place-results"
					role="listbox"
					className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-lg border border-slate-900/10 bg-white shadow-lg"
				>
					{!index ? (
						<p className="px-4 py-3 text-[14px] text-slate-500">
							Loading places…
						</p>
					) : postcodes.length > 0 ? (
						postcodes.map((page, position) => (
							<Link
								key={page.href}
								href={page.href}
								role="option"
								aria-selected={position === active}
								className={`block px-4 py-3 text-[14px] text-slate-800 hover:bg-slate-50 ${position === active ? "bg-slate-50" : ""}`}
							>
								{page.label}
							</Link>
						))
					) : results.length === 0 ? (
						<p className="px-4 py-3 text-[14px] text-slate-500">
							No place matches that code or name.
						</p>
					) : (
						results.map((entry, position) => {
							const [
								id,
								name,
								kind,
								parent,
								firstYear,
								lastYear,
							] = entry;
							return (
								<button
									key={id}
									type="button"
									role="option"
									aria-selected={position === active}
									onMouseEnter={() => setActive(position)}
									onClick={() => open(entry)}
									className={`flex w-full items-baseline justify-between gap-4 px-4 py-2.5 text-left ${position === active ? "bg-slate-100" : ""}`}
								>
									<span className="min-w-0">
										<span className="text-[15px] font-medium text-slate-900">
											{name}
										</span>
										<span className="ml-2 text-[13px] text-slate-500">
											{placeKindName(kind, id)}
											{parent ? `, ${parent}` : ""}
										</span>
									</span>
									<span className="shrink-0 text-[12.5px] text-slate-500">
										{/^[A-Z0-9]+$/.test(id) ? id : ""}
										{lastYear !== null && lastYear !== 0
											? ` · ${firstYear} to ${lastYear}`
											: ""}
									</span>
								</button>
							);
						})
					)}
				</div>
			)}
		</div>
	);
}
