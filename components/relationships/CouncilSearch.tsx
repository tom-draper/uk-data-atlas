"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { SearchIcon } from "@/components/navigation/icons";
import type { CouncilRow } from "@/lib/relationships/measures";
import { GLASS } from "./style";

const LISTED = 6;

/** Councils whose name holds the query, those starting with it first. */
function matching(councils: readonly CouncilRow[], query: string) {
	const wanted = query.trim().toLowerCase();
	if (!wanted) return [];
	const at = ([, name]: CouncilRow) => name.toLowerCase().indexOf(wanted);
	return councils
		.filter((council) => at(council) >= 0)
		.sort((a, b) => Number(at(a) > 0) - Number(at(b) > 0))
		.slice(0, LISTED);
}

/** Finds a council by name to pick it out on the plot. */
export default function CouncilSearch({
	councils,
	picked,
	onPick,
}: {
	councils: readonly CouncilRow[];
	picked: CouncilRow | undefined;
	onPick: (council: string | undefined) => void;
}) {
	const [query, setQuery] = useState<string>();
	const [active, setActive] = useState(0);
	const listId = useId();
	const results = matching(councils, query ?? "");
	const pick = (council: CouncilRow | undefined) => {
		if (!council) return;
		setQuery(undefined);
		onPick(council[0]);
	};

	return (
		<div
			className="relative"
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget))
					setQuery(undefined);
			}}
		>
			<div
				className={`flex h-[38px] items-center gap-2.5 rounded-full px-3.5 focus-within:border-slate-400 ${GLASS}`}
			>
				<SearchIcon className="size-4 shrink-0 text-slate-500" />
				<input
					type="text"
					value={query ?? picked?.[1] ?? ""}
					onChange={(event) => {
						setQuery(event.target.value);
						setActive(0);
					}}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown")
							setActive((index) =>
								Math.min(index + 1, results.length - 1),
							);
						else if (event.key === "ArrowUp")
							setActive((index) => Math.max(index - 1, 0));
						else if (event.key === "Enter") pick(results[active]);
						else if (event.key === "Escape") setQuery(undefined);
						else return;
						event.preventDefault();
					}}
					placeholder="Find a council"
					className="min-w-0 flex-1 bg-transparent text-[14px] text-slate-900 outline-none placeholder:text-slate-500"
					role="combobox"
					aria-label="Find a council"
					aria-expanded={results.length > 0}
					aria-controls={listId}
					aria-activedescendant={
						results[active]
							? `${listId}-${results[active][0]}`
							: undefined
					}
					aria-autocomplete="list"
				/>
				{picked && query === undefined && (
					<button
						type="button"
						onClick={() => onPick(undefined)}
						aria-label={`Clear ${picked[1]}`}
						className="-mr-1.5 cursor-pointer rounded-full p-1 text-slate-500 hover:text-slate-900"
					>
						<X aria-hidden className="size-3.5" />
					</button>
				)}
			</div>
			{query?.trim() && (
				<div
					id={listId}
					role="listbox"
					aria-label="Councils"
					className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-slate-900/10 bg-white/95 py-1 shadow-lg backdrop-blur-md"
				>
					{results.map((council, index) => (
						<button
							key={council[0]}
							id={`${listId}-${council[0]}`}
							type="button"
							role="option"
							aria-selected={index === active}
							onMouseEnter={() => setActive(index)}
							onClick={() => pick(council)}
							className={`block w-full cursor-pointer px-3.5 py-2 text-left text-[14px] text-slate-900 ${index === active ? "bg-slate-900/5" : ""}`}
						>
							{council[1]}
						</button>
					))}
					{results.length === 0 && (
						<p className="px-3.5 py-2 text-[14px] text-slate-500">
							No council matches that name.
						</p>
					)}
				</div>
			)}
		</div>
	);
}
