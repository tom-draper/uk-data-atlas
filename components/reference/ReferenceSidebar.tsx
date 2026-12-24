"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { SearchIcon } from "@/components/navigation/icons";

interface SectionLink {
	id: string;
	title: string;
}

export interface ReferenceGroup {
	title: string;
	links: SectionLink[];
	/** Long runs of similar sections, closed until read, searched or opened. */
	folds?: { title: string; links: SectionLink[] }[];
}

function SectionLinks({
	links,
	current,
}: {
	links: SectionLink[];
	current: string | null;
}) {
	return (
		<ul className="space-y-px">
			{links.map((link) => {
				const active = current === link.id;
				return (
					<li key={link.id}>
						<a
							href={`#${link.id}`}
							aria-current={active ? "location" : undefined}
							className={`block rounded-md px-2 py-[5px] text-[13.5px] transition-colors ${
								active
									? "bg-slate-900/[0.07] font-medium text-slate-900"
									: "text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900"
							}`}
						>
							{link.title}
						</a>
					</li>
				);
			})}
		</ul>
	);
}

/** The page's sections, following the one being read. */
export default function ReferenceSidebar({
	label,
	groups,
}: {
	label: string;
	groups: ReferenceGroup[];
}) {
	const [query, setQuery] = useState("");
	const [current, setCurrent] = useState<string | null>(null);
	// The folds opened or closed by hand.
	const [toggled, setToggled] = useState<Record<string, boolean>>({});
	const list = useRef<HTMLDivElement>(null);
	const needle = query.trim().toLowerCase();

	useEffect(() => {
		const ids = groups.flatMap((group) =>
			[group, ...(group.folds ?? [])].flatMap(({ links }) =>
				links.map((link) => link.id),
			),
		);
		const sections = ids
			.map((id) => document.getElementById(id))
			.filter((section) => section !== null)
			// The menu's order isn't always the page's.
			.sort((a, b) =>
				a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
					? -1
					: 1,
			);
		// The last section whose heading has passed the top third of the screen.
		const update = () => {
			const line = window.innerHeight / 3;
			let reading: string | null = null;
			for (const section of sections) {
				if (section.getBoundingClientRect().top > line) break;
				reading = section.id;
			}
			setCurrent(reading ?? ids[0] ?? null);
		};
		update();
		window.addEventListener("scroll", update, { passive: true });
		return () => window.removeEventListener("scroll", update);
	}, [groups]);

	// Keep the section being read in view in a long list.
	useEffect(() => {
		list.current
			?.querySelector('[aria-current="location"]')
			?.scrollIntoView({ block: "nearest" });
	}, [current]);

	const matching = (links: SectionLink[], foldTitle = "") => {
		const words = needle.split(/\s+/);
		return links.filter(({ title }) => {
			const text = `${foldTitle} ${title}`.toLowerCase();
			return words.every((word) => text.includes(word));
		});
	};
	const visible = groups
		.map((group) => ({
			...group,
			links: matching(group.links),
			folds: group.folds
				?.map((fold) => ({
					...fold,
					links: matching(fold.links, fold.title),
				}))
				.filter((fold) => fold.links.length > 0),
		}))
		.filter((group) => group.links.length > 0 || group.folds?.length);

	return (
		<nav aria-label={label} className="flex min-h-0 flex-col">
			<label className="relative mb-2 block">
				<span className="sr-only">Search {label.toLowerCase()}</span>
				<SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder={`Search ${label.toLowerCase()}`}
					className="w-full rounded-md border border-slate-900/[0.08] bg-white/70 py-1.5 pr-2 pl-8 text-[13px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:ring-2 focus:ring-slate-500/15"
				/>
			</label>

			<div
				ref={list}
				className="docs-scroll min-h-0 w-full min-w-full flex-1 overflow-y-auto pb-8"
			>
				{visible.map((group) => (
					<div key={group.title} className="mt-6 first:mt-3">
						<p className="mb-1 px-2 text-[13.5px] font-semibold text-slate-900">
							{group.title}
						</p>
						<SectionLinks links={group.links} current={current} />
						{group.folds?.map((fold) => {
							const key = `${group.title}/${fold.title}`;
							const open =
								needle !== "" ||
								(toggled[key] ??
									fold.links.some((l) => l.id === current));
							return (
								<div key={key}>
									<button
										type="button"
										onClick={() =>
											setToggled((all) => ({
												...all,
												[key]: !open,
											}))
										}
										aria-expanded={open}
										className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-[5px] text-left text-[13.5px] text-slate-600 transition-colors hover:bg-slate-900/[0.04] hover:text-slate-900"
									>
										{fold.title}
										<span className="ml-auto text-[12px] text-slate-400 tabular-nums">
											{fold.links.length}
										</span>
										<ChevronRight
											className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}
										/>
									</button>
									{open && (
										<div className="mt-0.5 mb-2 ml-3 border-l border-slate-900/[0.08] pl-1">
											<SectionLinks
												links={fold.links}
												current={current}
											/>
										</div>
									)}
								</div>
							);
						})}
					</div>
				))}

				{visible.length === 0 && (
					<p className="px-2 py-6 text-center text-[13px] text-slate-500">
						Nothing matches “{query}”.
					</p>
				)}
			</div>
		</nav>
	);
}
