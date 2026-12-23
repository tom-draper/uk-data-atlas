"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fetchAtlasPage } from "@/lib/data/atlasData";
import { placeKindName } from "@/lib/places/labels";
import { postcodePages } from "@/lib/places/postcodePages";
import { searchPlaces } from "@/lib/places/search";
import { namesPage, searchSite, type SiteEntry } from "@/lib/search/siteSearch";
import type { PlaceIndex } from "@uk-data-atlas/catalogue/place-profile";

type Result = { href: string; label: string; detail?: string; tag?: string };
type Group = { label: string; results: Result[] };

const PLACE_LIMIT = 8;

const siteResult = ({ type, label, detail, href }: SiteEntry): Result => ({
	href,
	label,
	detail,
	tag: type,
});

function placeResults(index: PlaceIndex | undefined, query: string): Result[] {
	const postcodes = postcodePages(query).map((page) => ({
		...page,
		tag: "Postcode",
	}));
	const places = index
		? searchPlaces(index, query)
				.slice(0, PLACE_LIMIT)
				.map(([id, name, kind, parent, firstYear, lastYear]) => ({
					href: `/places/${id}`,
					label: name,
					detail:
						[
							parent,
							lastYear === null || lastYear === 0
								? null
								: `${firstYear} to ${lastYear}`,
						]
							.filter(Boolean)
							.join(", ") || undefined,
					tag: placeKindName(kind, id),
				}))
		: [];
	return [...postcodes, ...places];
}

/** What the search offers before anything is typed. */
const suggested = (entries: readonly SiteEntry[]) =>
	entries.filter(({ type }) => type === "Topic" || type === "Page");

/** Whether a key press belongs to something the reader is typing into. */
const isTyping = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable ||
		/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Finds any place or page of the site. Its indexes are fetched when it is
 * first opened, so a page costs nothing until someone searches.
 */
export default function SiteSearch() {
	const router = useRouter();
	const dialog = useRef<HTMLDialogElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const listId = useId();
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const [entries, setEntries] = useState<SiteEntry[]>();
	const [places, setPlaces] = useState<PlaceIndex>();
	const [failed, setFailed] = useState(false);

	const show = () => {
		setOpen(true);
		// Closed a moment ago, and not yet taken off the page.
		if (dialog.current && !dialog.current.open) dialog.current.showModal();
		setQuery("");
		setActive(0);
		setFailed(false);
		if (!entries)
			void fetch("/data/search")
				.then((response) => {
					if (!response.ok) throw new Error(`${response.status}`);
					return response.json() as Promise<SiteEntry[]>;
				})
				.then(setEntries)
				.catch(() => setFailed(true));
		if (!places)
			void fetchAtlasPage<PlaceIndex>("places-index")
				.then(setPlaces)
				.catch(() => setFailed(true));
	};

	useEffect(() => {
		if (open && !dialog.current?.open) dialog.current?.showModal();
	}, [open]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const shortcut =
				(event.key.toLowerCase() === "k" &&
					(event.ctrlKey || event.metaKey)) ||
				(event.key === "/" && !isTyping(event.target));
			if (!shortcut || dialog.current?.open) return;
			event.preventDefault();
			show();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	});

	const groups = useMemo<Group[]>(() => {
		if (!query.trim())
			return [
				{
					label: "Go to",
					results: suggested(entries ?? []).map(siteResult),
				},
			];
		const found = searchSite(entries ?? [], query);
		const site = {
			label: "Pages and data",
			results: found.map(siteResult),
		};
		const place = { label: "Places", results: placeResults(places, query) };
		return (
			namesPage(found[0], query) ? [site, place] : [place, site]
		).filter(({ results }) => results.length > 0);
	}, [entries, places, query]);
	const results = groups.flatMap((group) => group.results);
	const loading = !failed && (!entries || !places);

	const move = (to: number) => {
		setActive(to);
		list.current
			?.querySelectorAll('[role="option"]')
			[to]?.scrollIntoView({ block: "nearest" });
	};
	const close = () => dialog.current?.close();

	let position = 0;
	return (
		<>
			<button
				type="button"
				onClick={show}
				aria-label="Search"
				title="Search (Ctrl K)"
				aria-haspopup="dialog"
				className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900"
			>
				<Search aria-hidden className="h-[18px] w-[18px]" />
			</button>
			{open &&
				createPortal(
					<dialog
						ref={dialog}
						aria-label="Search the site"
						onClose={(event) => {
							if (!event.currentTarget.open) setOpen(false);
						}}
						onClick={(event) => {
							// Only a click on the backdrop has the dialog as its target.
							if (event.target === event.currentTarget) close();
						}}
						className="mx-auto mt-3 w-[min(640px,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-slate-900/10 bg-white p-0 text-slate-700 shadow-[0_24px_64px_rgba(15,23,42,0.28)] backdrop:bg-black/40 sm:mt-[12vh]"
					>
						<div className="flex max-h-[min(560px,calc(100dvh-1.5rem))] flex-col">
							<div className="flex items-center gap-3 border-b border-slate-900/10 px-4">
								<Search
									aria-hidden
									className="h-5 w-5 shrink-0 text-slate-400"
								/>
								<input
									type="text"
									value={query}
									autoFocus
									autoComplete="off"
									autoCorrect="off"
									spellCheck={false}
									enterKeyHint="go"
									onChange={(event) => {
										setQuery(event.target.value);
										setActive(0);
										list.current?.scrollTo(0, 0);
									}}
									onKeyDown={(event) => {
										if (event.key === "ArrowDown")
											move(
												Math.min(
													active + 1,
													Math.max(
														results.length - 1,
														0,
													),
												),
											);
										else if (event.key === "ArrowUp")
											move(Math.max(active - 1, 0));
										else if (event.key === "Enter") {
											const result = results[active];
											if (!result) return;
											close();
											router.push(result.href);
										} else return;
										event.preventDefault();
									}}
									placeholder="Search places, topics, maps and datasets"
									aria-label="Search places, topics, maps and datasets"
									role="combobox"
									aria-expanded={results.length > 0}
									aria-controls={listId}
									aria-autocomplete="list"
									aria-activedescendant={
										results.length > 0
											? `${listId}-${active}`
											: undefined
									}
									className="min-w-0 flex-1 bg-transparent py-3.5 text-[16px] text-slate-900 outline-none placeholder:text-slate-400"
								/>
								<button
									type="button"
									onClick={close}
									className="shrink-0 cursor-pointer rounded-md border border-slate-900/10 px-1.5 py-0.5 text-[12px] text-slate-500 hover:text-slate-900"
								>
									Close
								</button>
							</div>
							<div
								ref={list}
								id={listId}
								role="listbox"
								aria-label="Results"
								className="docs-scroll overflow-y-auto overscroll-contain p-2"
							>
								{groups.map(({ label, results }) => (
									<div
										key={label}
										role="group"
										aria-label={label}
									>
										{results.length > 0 && (
											<p
												aria-hidden
												className="px-3 pt-2 pb-1 text-[12.5px] font-medium text-slate-500"
											>
												{label}
											</p>
										)}
										{results.map((result) => {
											const at = position++;
											return (
												<Link
													key={result.href}
													id={`${listId}-${at}`}
													href={result.href}
													prefetch={false}
													role="option"
													aria-selected={
														at === active
													}
													tabIndex={-1}
													onMouseMove={() =>
														setActive(at)
													}
													onClick={close}
													className={`flex items-baseline justify-between gap-4 rounded-md px-3 py-2 ${at === active ? "bg-slate-100" : ""}`}
												>
													<span className="min-w-0">
														<span className="text-[15px] font-medium text-slate-900">
															{result.label}
														</span>
														{result.detail && (
															<span className="ml-2 text-[13px] text-slate-500">
																{result.detail}
															</span>
														)}
													</span>
													{result.tag &&
														query.trim() && (
															<span className="shrink-0 text-[12.5px] text-slate-500">
																{result.tag}
															</span>
														)}
												</Link>
											);
										})}
									</div>
								))}
							</div>
							{(loading || failed || results.length === 0) && (
								<p
									role="status"
									className="px-5 pt-1 pb-4 text-[14px] text-slate-500"
								>
									{loading
										? "Loading…"
										: failed
											? "Some results could not be loaded. Close the search and try again."
											: `Nothing matches “${query.trim()}”.`}
								</p>
							)}
						</div>
					</dialog>,
					document.body,
				)}
		</>
	);
}
