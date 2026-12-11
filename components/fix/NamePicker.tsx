"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/docs/Page";
import { areaParents, mapLimit } from "@/lib/fix/api";
import {
	parentLabel,
	type AmbiguousName,
	type Choices,
} from "@/lib/fix/choices";
import type { ReleaseRef } from "@/lib/fix/types";
import { Button, Choice } from "./ui";

const PAGE = 20;
const PARENT_CONCURRENCY = 4;

const count = (value: number) => value.toLocaleString("en-GB");

/**
 * One choice per name that means more than one area. The areas holding a
 * name's candidates are read when it is opened, one request each, so
 * same-named areas can be told apart without spending a request on every
 * candidate up front.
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
	// A code maps to null when no area holds it or its parents failed to load.
	const [parents, setParents] = useState<ReadonlyMap<string, string | null>>(
		new Map(),
	);
	const requested = useRef(new Set<string>());
	const controller = useRef<AbortController | null>(null);

	useEffect(() => {
		requested.current = new Set();
		setParents(new Map());
		const active = new AbortController();
		controller.current = active;
		return () => active.abort();
	}, [release]);

	/** Reads the areas holding a name's candidates, once each. */
	function loadParents(name: AmbiguousName) {
		const signal = controller.current?.signal;
		const missing = name.candidates
			.map((candidate) => candidate.code)
			.filter((code) => !requested.current.has(code));
		if (!signal || missing.length === 0) return;
		for (const code of missing) requested.current.add(code);
		void mapLimit(missing, PARENT_CONCURRENCY, async (code) => {
			let label: string | null = null;
			try {
				label =
					parentLabel(await areaParents(release, code, signal)) ??
					null;
			} catch (error) {
				if ((error as Error).name === "AbortError") return;
			}
			setParents((current) => new Map(current).set(code, label));
		}).catch(() => {});
	}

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
				several areas. Open a name to see where each area is, then
				choose the one you mean. Every row with that name uses it. A
				parent column, such as local authority, can settle them too.
			</p>
			<ul className="mt-4 divide-y divide-slate-900/[0.06] border-y border-slate-900/[0.06]">
				{names.slice(0, shown).map((name, index) => {
					const code = choices.get(name.key) ?? "";
					const picked = name.candidates.find(
						(candidate) => candidate.code === code,
					);
					const pickedParent = picked && parents.get(picked.code);
					return (
						<li key={name.key}>
							<details
								onToggle={(event) => {
									if (event.currentTarget.open)
										loadParents(name);
								}}
							>
								<summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 py-2.5 text-[14px] text-slate-700 hover:text-slate-900">
									<span className="font-mono text-slate-900">
										{name.value}
									</span>
									{name.parent && (
										<span>in {name.parent}</span>
									)}
									<span className="text-[13px] text-slate-500">
										{count(name.rows)}{" "}
										{name.rows === 1 ? "row" : "rows"},{" "}
										{name.candidates.length} areas
									</span>
									<span
										className={
											picked
												? "ml-auto text-[13px] font-medium text-emerald-800"
												: "ml-auto text-[13px] text-slate-500"
										}
									>
										{picked
											? `${picked.code}${pickedParent ? `, ${pickedParent}` : ""}`
											: "Not chosen"}
									</span>
								</summary>
								<fieldset className="space-y-1.5 pb-3 pl-1">
									<legend className="sr-only">
										The area &ldquo;{name.value}&rdquo;
										means
									</legend>
									<Choice
										name={`fix-name-${index}`}
										value=""
										checked={!picked}
										onChange={(value) =>
											choose(name.key, value)
										}
									>
										Not chosen
									</Choice>
									{name.candidates.map((candidate) => {
										const parent = parents.get(
											candidate.code,
										);
										return (
											<Choice
												key={candidate.code}
												name={`fix-name-${index}`}
												value={candidate.code}
												checked={
													code === candidate.code
												}
												onChange={(value) =>
													choose(name.key, value)
												}
											>
												{candidate.name}
												{parent
													? `, in ${parent}`
													: parent === undefined
														? "…"
														: ""}{" "}
												<span className="font-mono text-[13px] text-slate-500">
													{candidate.code}
												</span>
											</Choice>
										);
									})}
								</fieldset>
							</details>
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
