"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { fetchAtlasPage } from "@/lib/data/atlasData";
import { compareHref } from "@/lib/places/compare";
import { geographyNoun, placeKindName } from "@/lib/places/labels";
import { searchPlaces } from "@/lib/places/search";
import type {
	PlaceIndex,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";

const boxClass =
	"flex min-h-[50px] items-center gap-3 rounded-lg border border-slate-900/10 bg-white px-4 py-3 shadow-sm focus-within:border-slate-400";

/** One place to compare: a search box until a place is picked. */
function PlaceField({
	label,
	colour,
	placeholder,
	index,
	failed,
	picked,
	onFocus,
	onPick,
}: {
	label: string;
	/** What the page draws the place in, once it is being compared. */
	colour?: string;
	placeholder: string;
	index: PlaceIndex | undefined;
	failed: boolean;
	picked: PlaceIndexEntry | undefined;
	onFocus: () => void;
	onPick: (entry: PlaceIndexEntry | undefined) => void;
}) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const listId = useId();
	const results = useMemo(
		() => (index ? searchPlaces(index, query) : []),
		[index, query],
	);
	const pick = (entry: PlaceIndexEntry | undefined) => {
		if (!entry) return;
		setQuery("");
		setActive(0);
		onPick(entry);
	};

	if (picked) {
		const [id, name, kind, parent] = picked;
		return (
			<div>
				<p className="mb-2 text-[14px] font-medium text-slate-900">
					{label}
				</p>
				<div className={boxClass}>
					{colour && (
						<i
							className="size-3 shrink-0 rounded-full"
							style={{ background: colour }}
						/>
					)}
					<p className="min-w-0 flex-1 text-[16px] font-medium text-slate-900">
						{name}
						<span className="ml-2 text-[13px] font-normal text-slate-500">
							{placeKindName(kind, id)}
							{parent ? `, ${parent}` : ""}
						</span>
					</p>
					<button
						type="button"
						onClick={() => onPick(undefined)}
						aria-label={`Change ${name}`}
						className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
					>
						<X aria-hidden className="h-4 w-4" />
					</button>
				</div>
			</div>
		);
	}

	const searching = query.trim() !== "";
	return (
		<div className="relative">
			<label>
				<span className="mb-2 block text-[14px] font-medium text-slate-900">
					{label}
				</span>
				<span className={boxClass}>
					<input
						type="search"
						value={query}
						onFocus={onFocus}
						onChange={(event) => {
							// Also here, so typing retries a failed load.
							onFocus();
							setQuery(event.target.value);
							setActive(0);
						}}
						onKeyDown={(event) => {
							if (event.key === "ArrowDown")
								setActive((value) =>
									Math.max(
										0,
										Math.min(value + 1, results.length - 1),
									),
								);
							else if (event.key === "ArrowUp")
								setActive((value) => Math.max(value - 1, 0));
							else if (event.key === "Enter")
								pick(results[active]);
							else return;
							event.preventDefault();
						}}
						placeholder={placeholder}
						className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400"
						role="combobox"
						aria-label={label}
						aria-expanded={searching}
						aria-controls={listId}
						aria-activedescendant={
							results[active]
								? `${listId}-${results[active][0]}`
								: undefined
						}
						aria-autocomplete="list"
					/>
				</span>
			</label>
			{searching && (
				<div
					id={listId}
					role="listbox"
					aria-label={label}
					className="absolute inset-x-0 top-full z-20 mt-2 max-h-[360px] overflow-y-auto rounded-lg border border-slate-900/10 bg-white shadow-lg"
				>
					{results.length === 0 ? (
						<p className="px-4 py-3 text-[14px] text-slate-500">
							{failed
								? "Couldn't load the places. Check your connection and type again."
								: index
									? "No place matches that name or code."
									: "Loading places…"}
						</p>
					) : (
						results.map((entry, position) => {
							const [id, name, kind, parent] = entry;
							return (
								<button
									key={id}
									id={`${listId}-${id}`}
									type="button"
									role="option"
									aria-selected={position === active}
									onMouseEnter={() => setActive(position)}
									onClick={() => pick(entry)}
									className={`flex w-full cursor-pointer items-baseline justify-between gap-4 px-4 py-2.5 text-left ${position === active ? "bg-slate-100" : ""}`}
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
										{id}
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

/** The areas that can be compared with the other pick. */
const comparable = (
	index: PlaceIndex | undefined,
	other: PlaceIndexEntry | undefined,
) =>
	index && other
		? {
				...index,
				areas: index.areas.filter(
					([id, , kind]) => kind === other[2] && id !== other[0],
				),
			}
		: index;

/**
 * Pick two current areas and open the page comparing them. Only areas of the
 * same kind can be compared, so either pick narrows the other's search. Given
 * the pair a page compares, changing either opens the new pair at once.
 */
export default function ComparePicker({
	current,
	colours,
}: {
	current?: readonly [PlaceIndexEntry, PlaceIndexEntry];
	colours?: readonly [string, string];
}) {
	const router = useRouter();
	const [index, setIndex] = useState<PlaceIndex>();
	const [failed, setFailed] = useState(false);
	const [first, setFirst] = useState(current?.[0]);
	const [second, setSecond] = useState(current?.[1]);
	const loading = useRef(false);

	const load = () => {
		if (loading.current) return;
		loading.current = true;
		setFailed(false);
		void fetchAtlasPage<PlaceIndex>("places-index")
			.then((loaded) =>
				setIndex({
					...loaded,
					named: [],
					areas: loaded.areas.filter(
						([, , , , , lastYear]) => lastYear === null,
					),
				}),
			)
			.catch(() => {
				loading.current = false;
				setFailed(true);
			});
	};

	const open = (a?: PlaceIndexEntry, b?: PlaceIndexEntry) => {
		if (current && a && b) router.push(compareHref(a[0], b[0]));
	};

	const firstIndex = useMemo(
		() => comparable(index, second),
		[index, second],
	);
	const secondIndex = useMemo(() => comparable(index, first), [index, first]);
	const placeholder = (other: PlaceIndexEntry | undefined, name: string) =>
		other ? `Another ${geographyNoun(other[2])}` : name;

	return (
		<div>
			<div className="grid gap-4 sm:grid-cols-2">
				<PlaceField
					label="First place"
					placeholder={placeholder(second, "A name like Leeds")}
					index={firstIndex}
					failed={failed}
					picked={first}
					onFocus={load}
					colour={colours?.[0]}
					onPick={(entry) => {
						setFirst(entry);
						open(entry, second);
					}}
				/>
				<PlaceField
					label="Second place"
					placeholder={placeholder(first, "A name like Manchester")}
					index={secondIndex}
					failed={failed}
					picked={second}
					onFocus={load}
					colour={colours?.[1]}
					onPick={(entry) => {
						setSecond(entry);
						open(first, entry);
					}}
				/>
			</div>
			{!current && (
				<div className="mt-5">
					{first && second ? (
						<Link
							href={compareHref(first[0], second[0])}
							className="inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-slate-800"
						>
							Compare
						</Link>
					) : (
						<p className="text-[14px] text-slate-500">
							Pick two places of the same kind, such as two
							councils, two wards or two constituencies.
						</p>
					)}
				</div>
			)}
		</div>
	);
}
