"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/docs/Page";
import { areaParents, mapLimit } from "@/lib/fix/api";
import {
	parentLabel,
	type AmbiguousName,
	type Choices,
} from "@/lib/fix/choices";
import type { ReleaseRef } from "@/lib/fix/types";
import { Button, labelClass, selectClass } from "./ui";

const PAGE = 20;
const PARENT_CONCURRENCY = 4;

const count = (value: number) => value.toLocaleString("en-GB");

/**
 * One choice per name that means more than one area. The areas holding each
 * candidate are read as the names come into view, so same-named areas can be
 * told apart.
 */
export default function NamePicker({
	names,
	release,
	choices,
	onChange,
}: {
	names: AmbiguousName[];
	release: ReleaseRef;
	choices: Choices;
	onChange: (choices: Choices) => void;
}) {
	const [shown, setShown] = useState(PAGE);
	// Undefined while loading, null when the area has no parent to show.
	const [parents, setParents] = useState<ReadonlyMap<string, string | null>>(
		new Map(),
	);

	const visible = names.slice(0, shown);
	const wanted = useMemo(() => {
		const codes = new Set<string>();
		for (const name of names.slice(0, shown))
			for (const candidate of name.candidates) codes.add(candidate.code);
		return [...codes];
	}, [names, shown]);

	useEffect(() => {
		const missing = wanted.filter((code) => !parents.has(code));
		if (missing.length === 0) return;
		const controller = new AbortController();
		void mapLimit(missing, PARENT_CONCURRENCY, async (code) => {
			let label: string | null = null;
			try {
				label =
					parentLabel(
						await areaParents(release, code, controller.signal),
					) ?? null;
			} catch (error) {
				if ((error as Error).name === "AbortError") return;
			}
			setParents((current) => new Map(current).set(code, label));
		}).catch(() => {});
		return () => controller.abort();
		// `parents` is read only to skip codes already loaded.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [wanted, release]);

	const chosen = names.filter((name) => choices.has(name.key)).length;

	function choose(key: string, code: string) {
		const next = new Map(choices);
		if (code) next.set(key, code);
		else next.delete(key);
		onChange(next);
	}

	return (
		<Card className="mt-3 p-4 sm:p-5">
			<h3 className="text-[16px] font-semibold text-slate-900">
				Choose the area for names that mean more than one
			</h3>
			<p className="mt-1 text-[14px] text-slate-600">
				{names.length === 1
					? "One name in your column matches"
					: `${count(names.length)} names in your column match`}{" "}
				several areas. Choose the one you mean, and every row with that
				name uses it. A parent column, such as local authority, can
				settle them too.
			</p>
			<ul className="mt-4 space-y-3">
				{visible.map((name) => {
					const id = `fix-name-${name.key.replace(/[^a-z0-9]+/gi, "-")}`;
					return (
						<li key={name.key}>
							<label htmlFor={id} className={labelClass}>
								<span className="font-mono text-slate-900">
									{name.value}
								</span>
								{name.parent && ` in ${name.parent}`}
								<span className="font-normal text-slate-500">
									{" "}
									· {count(name.rows)}{" "}
									{name.rows === 1 ? "row" : "rows"},{" "}
									{name.candidates.length} areas
								</span>
							</label>
							<select
								id={id}
								className={selectClass}
								value={choices.get(name.key) ?? ""}
								onChange={(event) =>
									choose(name.key, event.target.value)
								}
							>
								<option value="">Not chosen</option>
								{name.candidates.map((candidate) => {
									const parent = parents.get(candidate.code);
									return (
										<option
											key={candidate.code}
											value={candidate.code}
										>
											{`${candidate.name}${parent ? `, in ${parent}` : ""} (${candidate.code})`}
										</option>
									);
								})}
							</select>
						</li>
					);
				})}
			</ul>
			<div className="mt-4 flex flex-wrap items-center gap-2">
				{names.length > shown && (
					<Button onClick={() => setShown((value) => value + PAGE)}>
						Show {count(Math.min(PAGE, names.length - shown))} more
					</Button>
				)}
				{chosen > 0 && (
					<Button onClick={() => onChange(new Map())}>
						Clear choices
					</Button>
				)}
				<span role="status" className="text-[13px] text-slate-600">
					{count(chosen)} of {count(names.length)} chosen
				</span>
			</div>
		</Card>
	);
}
