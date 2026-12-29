"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, KeyRound } from "lucide-react";
import CopyButton from "@/components/docs/CopyButton";
import { Pill } from "@/components/docs/Page";
import SchemaDiagram from "@/components/download/SchemaDiagram";
import { SearchIcon } from "@/components/navigation/icons";
import { paperCard } from "@/lib/docs/theme";
import type { Diagram } from "@/lib/download/diagram";
import {
	SCHEMA_GROUPS,
	type SchemaTable,
	type SchemaTableSummary,
	searchTables,
} from "@/lib/download/schema";

const DETAIL_URL = "/download/schema.json";
/** Links shown before the rest are folded away. */
const SHOWN_LINKS = 8;
const LONG_DESCRIPTION = 260;

const grouped = (n: number) => n.toLocaleString("en-GB");

const focusRing =
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600";

/** Names of related tables, each of which opens that table. */
function Links({
	title,
	names,
	onOpen,
}: {
	title: string;
	names: readonly string[];
	onOpen: (name: string) => void;
}) {
	const [all, setAll] = useState(false);
	if (names.length === 0) return null;
	const shown = all ? names : names.slice(0, SHOWN_LINKS);
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<h4 className="mr-1 w-[72px] shrink-0 text-[12.5px] text-slate-500">
				{title}
			</h4>
			{shown.map((name) => (
				<button
					key={name}
					type="button"
					onClick={() => onOpen(name)}
					className={`cursor-pointer rounded-md border border-slate-900/[0.08] bg-white/60 px-2 py-0.5 font-mono text-[12px] text-slate-700 transition-colors hover:border-slate-900/25 hover:text-slate-900 ${focusRing}`}
				>
					{name}
				</button>
			))}
			{names.length > shown.length && (
				<button
					type="button"
					onClick={() => setAll(true)}
					className={`cursor-pointer rounded px-1.5 text-[12.5px] text-slate-500 hover:text-slate-900 ${focusRing}`}
				>
					{names.length - shown.length} more
				</button>
			)}
		</div>
	);
}

function Description({ text }: { text: string }) {
	const [all, setAll] = useState(false);
	const long = text.length > LONG_DESCRIPTION;
	return (
		<div className="mt-2.5 max-w-[760px] text-[14px] leading-[1.6] text-slate-600">
			<p className={long && !all ? "line-clamp-3" : undefined}>{text}</p>
			{long && (
				<button
					type="button"
					aria-expanded={all}
					onClick={() => setAll(!all)}
					className={`mt-0.5 cursor-pointer rounded text-[13px] font-medium text-slate-700 hover:text-slate-900 ${focusRing}`}
				>
					{all ? "Show less" : "Read more"}
				</button>
			)}
		</div>
	);
}

function Columns({
	table,
	onOpen,
}: {
	table: SchemaTable;
	onOpen: (name: string) => void;
}) {
	return (
		<ul className="divide-y divide-slate-900/[0.06]">
			{table.columns.map(
				({ name, type, description, primaryKey, references }) => (
					<li
						key={name}
						className="grid gap-x-5 gap-y-1 py-2.5 md:grid-cols-[minmax(0,230px)_minmax(0,1fr)]"
					>
						<div className="min-w-0">
							<span className="flex items-center gap-1.5 font-mono text-[12.5px] text-slate-900">
								<span className="min-w-0 break-words">
									{name}
								</span>
								{primaryKey && (
									<KeyRound
										aria-label="Primary key"
										className="h-3 w-3 shrink-0 text-amber-600"
									/>
								)}
							</span>
							{type && (
								<span className="font-mono text-[11px] text-slate-500">
									{type.toLowerCase()}
								</span>
							)}
						</div>
						<div className="min-w-0 text-[13.5px] leading-[1.55] text-slate-600">
							{description}
							{references && (
								<button
									type="button"
									onClick={() => onOpen(references.table)}
									className={`mt-0.5 flex cursor-pointer items-center gap-1 rounded font-mono text-[12px] text-sky-700 hover:underline ${focusRing}`}
								>
									<ArrowRight
										aria-hidden
										className="h-3 w-3"
									/>
									{references.table}.{references.column}
								</button>
							)}
						</div>
					</li>
				),
			)}
		</ul>
	);
}

function Sample({ table }: { table: SchemaTable }) {
	return (
		<div
			// Wide tables scroll sideways, which a keyboard can only do in focus.
			tabIndex={0}
			role="region"
			aria-label={`First rows of ${table.name}`}
			className={`docs-scroll mt-3 overflow-auto rounded-lg ${focusRing}`}
			style={paperCard}
		>
			<table className="font-mono text-[12px] whitespace-nowrap text-slate-600">
				<thead>
					<tr className="border-b border-slate-900/[0.07] text-left text-slate-500">
						{table.columns.map(({ name }) => (
							<th
								key={name}
								scope="col"
								className="px-3 py-2 font-normal"
							>
								{name}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{table.sample.map((row, i) => (
						<tr key={i}>
							{row.map((cell, j) => (
								<td
									key={table.columns[j].name}
									className={`px-3 py-1.5 ${typeof cell === "number" ? "text-right tabular-nums" : ""}`}
								>
									{cell === null ? (
										<span className="text-slate-500">
											null
										</span>
									) : (
										cell
									)}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

type Tab = "columns" | "sample";

function Detail({
	table,
	tab,
	onTab,
	onOpen,
}: {
	table: SchemaTable;
	tab: Tab;
	onTab: (tab: Tab) => void;
	onOpen: (name: string) => void;
}) {
	const linksTo = [
		...new Set(
			table.columns.flatMap(({ references }) =>
				references && references.table !== table.name
					? [references.table]
					: [],
			),
		),
	];
	return (
		<>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
				<h3 className="min-w-0 font-mono text-[17px] font-medium break-words text-slate-900">
					{table.name}
				</h3>
				<Pill>{table.kind}</Pill>
				<span className="text-[13px] text-slate-500 tabular-nums">
					{table.rows !== null &&
						`${grouped(table.rows)} ${table.rows === 1 ? "row" : "rows"}, `}
					{table.columnCount} columns
				</span>
				<span className="ml-auto">
					<CopyButton
						tone="light"
						label="Copy a query for this table"
						value={`SELECT * FROM ${table.name} LIMIT 10;`}
					/>
				</span>
			</div>
			<Description key={table.name} text={table.description} />
			<div key={`${table.name}-links`} className="mt-4 grid gap-2">
				<Links title="Links to" names={linksTo} onOpen={onOpen} />
				<Links
					title="Used by"
					names={table.referencedBy}
					onOpen={onOpen}
				/>
				<Links
					title="Built from"
					names={table.builtFrom}
					onOpen={onOpen}
				/>
			</div>
			<div className="mt-5 flex gap-5 border-b border-slate-900/[0.08]">
				{(
					[
						["columns", "Columns"],
						["sample", "Sample rows"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						aria-pressed={tab === id}
						onClick={() => onTab(id)}
						className={`-mb-px cursor-pointer border-b-2 pb-2 text-[13.5px] font-medium transition-colors ${focusRing} ${
							tab === id
								? "border-slate-900 text-slate-900"
								: "border-transparent text-slate-500 hover:text-slate-900"
						}`}
					>
						{label}
					</button>
				))}
			</div>
			{tab === "columns" ? (
				<Columns table={table} onOpen={onOpen} />
			) : table.sample.length > 0 ? (
				<Sample table={table} />
			) : (
				<p className="py-4 text-[14px] text-slate-500">
					This one is empty in the current release.
				</p>
			)}
		</>
	);
}

/**
 * The map of the main tables, then every documented table and view. The list
 * and the first table come with the page; the rest load once the explorer is
 * near the screen.
 */
export default function SchemaExplorer({
	tables,
	initial,
	diagram,
}: {
	tables: readonly SchemaTableSummary[];
	initial: SchemaTable;
	diagram: Diagram;
}) {
	const [selected, setSelected] = useState(initial.name);
	const [tab, setTab] = useState<Tab>("columns");
	const [query, setQuery] = useState("");
	const [details, setDetails] = useState<ReadonlyMap<string, SchemaTable>>(
		() => new Map([[initial.name, initial]]),
	);
	const [near, setNear] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [failed, setFailed] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const pane = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!root.current) return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) setNear(true);
			},
			{ rootMargin: "800px" },
		);
		observer.observe(root.current);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		if (!near) return;
		const abort = new AbortController();
		fetch(DETAIL_URL, { signal: abort.signal })
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.json() as Promise<SchemaTable[]>;
			})
			.then((all) =>
				setDetails(new Map(all.map((table) => [table.name, table]))),
			)
			.catch(() => {
				if (!abort.signal.aborted) setFailed(true);
			});
		return () => abort.abort();
	}, [near, attempt]);

	const open = (name: string) => {
		setSelected(name);
		pane.current?.scrollTo({ top: 0 });
	};
	const found = searchTables(
		tables,
		query,
		({ name }) =>
			details.get(name)?.columns.map((column) => column.name) ?? [],
	);
	const searching = query.trim() !== "";
	const table = details.get(selected);

	const item = ({ name, kind, rows }: SchemaTableSummary) => (
		<li key={name}>
			<button
				type="button"
				aria-current={name === selected}
				onClick={() => open(name)}
				className={`flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-1 text-left transition-colors ${focusRing} ${
					name === selected
						? "bg-slate-900 text-white"
						: "text-slate-700 hover:bg-slate-900/[0.05]"
				}`}
			>
				<span className="min-w-0 truncate font-mono text-[12.5px]">
					{name}
				</span>
				<span
					className={`shrink-0 text-[11.5px] tabular-nums ${name === selected ? "text-white/70" : "text-slate-500"}`}
				>
					{kind === "view" ? "view" : grouped(rows ?? 0)}
				</span>
			</button>
		</li>
	);

	return (
		<div ref={root} className="grid grid-cols-[minmax(0,1fr)] gap-5">
			<SchemaDiagram
				diagram={diagram}
				selected={selected}
				onSelect={open}
				onDetails={() =>
					pane.current?.scrollIntoView({
						behavior: "smooth",
						block: "center",
					})
				}
			/>
			<div
				className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl lg:h-[720px] lg:grid-cols-[310px_minmax(0,1fr)]"
				style={paperCard}
			>
				<div className="flex min-h-0 flex-col border-b border-slate-900/[0.07] lg:border-r lg:border-b-0">
					<label className="flex items-center gap-2 border-b border-slate-900/[0.07] px-4 py-3 focus-within:bg-white/50">
						<SearchIcon className="h-4 w-4 shrink-0 text-slate-500" />
						<span className="sr-only">
							Search tables and columns
						</span>
						<input
							type="search"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Search tables and columns"
							className="w-full bg-transparent text-[14px] text-slate-900 outline-none placeholder:text-slate-500"
						/>
					</label>
					<nav
						aria-label="Tables and views"
						className="docs-scroll max-h-[280px] overflow-y-auto px-2 py-3 lg:max-h-none lg:flex-1"
					>
						{searching ? (
							found.length > 0 ? (
								<ul>{found.map(item)}</ul>
							) : (
								<p className="px-2.5 text-[13.5px] text-slate-500">
									No table or column matches.
								</p>
							)
						) : (
							SCHEMA_GROUPS.map((group) => {
								const members = tables.filter(
									(entry) => entry.group === group,
								);
								if (members.length === 0) return null;
								return (
									<details
										key={group}
										open={group !== "Supporting detail"}
										className="group mb-2"
									>
										<summary
											className={`cursor-pointer list-none rounded px-2.5 py-1 text-[12.5px] font-medium text-slate-500 hover:text-slate-900 [&::-webkit-details-marker]:hidden ${focusRing}`}
										>
											<span
												aria-hidden
												className="mr-1.5 inline-block text-slate-500 transition-transform group-open:rotate-90"
											>
												›
											</span>
											{group} ({members.length})
										</summary>
										<ul>{members.map(item)}</ul>
									</details>
								);
							})
						)}
					</nav>
				</div>
				<div
					ref={pane}
					className="docs-scroll min-h-0 min-w-0 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
				>
					{table ? (
						<Detail
							table={table}
							tab={tab}
							onTab={setTab}
							onOpen={open}
						/>
					) : failed ? (
						<p className="text-[14px] text-slate-600">
							The table details did not load.{" "}
							<button
								type="button"
								onClick={() => {
									setFailed(false);
									setAttempt(attempt + 1);
								}}
								className={`cursor-pointer rounded font-medium text-slate-900 underline ${focusRing}`}
							>
								Try again
							</button>
						</p>
					) : (
						<p className="text-[14px] text-slate-500">
							Loading {selected}
						</p>
					)}
				</div>
			</div>
		</div>
	);
}
