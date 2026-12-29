"use client";

import { useState } from "react";
import ShowSql from "@/components/download/ShowSql";
import CopyButton from "@/components/docs/CopyButton";
import { paperCard } from "@/lib/docs/theme";
import { CONVERSATIONS, STARTER_PROMPT } from "@/lib/download/examples";

/** Questions a reader can pick, each with its answer and the SQL behind it. */
export default function AskExample() {
	const [selected, setSelected] = useState(CONVERSATIONS[0].id);
	const current =
		CONVERSATIONS.find(({ id }) => id === selected) ?? CONVERSATIONS[0];

	return (
		<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-10">
			<div>
				<h3
					id="ask-questions"
					className="text-[13px] font-medium text-slate-500"
				>
					Try a question
				</h3>
				<ul
					aria-labelledby="ask-questions"
					className="mt-2.5 grid gap-2"
				>
					{CONVERSATIONS.map(({ id, question }) => (
						<li key={id}>
							<button
								type="button"
								aria-pressed={id === current.id}
								onClick={() => setSelected(id)}
								className={`w-full cursor-pointer rounded-lg border px-3.5 py-2.5 text-left text-[14px] leading-[1.45] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
									id === current.id
										? "border-slate-900/25 bg-white/85 font-medium text-slate-900"
										: "border-slate-900/[0.07] bg-white/35 text-slate-600 hover:bg-white/70 hover:text-slate-900"
								}`}
							>
								{question}
							</button>
						</li>
					))}
				</ul>
			</div>

			<div className="min-w-0 rounded-2xl p-4 sm:p-6" style={paperCard}>
				<div aria-live="polite" className="grid gap-4">
					<p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-4 py-2.5 text-[14.5px] leading-[1.5] text-white">
						<span className="sr-only">You ask: </span>
						{current.question}
					</p>
					<div className="mr-auto max-w-[92%] rounded-2xl rounded-bl-md border border-slate-900/[0.07] bg-white/80 px-4 py-3 text-[14.5px] leading-[1.6] text-slate-700">
						<p>
							<span className="sr-only">The AI answers: </span>
							{current.answer}
						</p>
						{current.list && (
							<ul className="mt-2 divide-y divide-slate-900/[0.06]">
								{current.list.map(({ label, value }) => (
									<li
										key={label}
										className="flex justify-between gap-6 py-1.5"
									>
										<span>{label}</span>
										<span className="shrink-0 font-medium text-slate-900 tabular-nums">
											{value}
										</span>
									</li>
								))}
							</ul>
						)}
						{current.note && (
							<p className="mt-2 text-[13px] text-slate-500">
								{current.note}
							</p>
						)}
					</div>
				</div>
				<ShowSql
					key={current.id}
					sql={current.queries.map(({ sql }) => sql).join("\n\n")}
				/>
				<p className="mt-3 text-[12.5px] text-slate-500">
					Example wording. The figures are what the SQL returns from
					this release.
				</p>
			</div>

			<div className="lg:col-span-2">
				<h3 className="text-[13px] font-medium text-slate-500">
					Paste this into an assistant that can open local files
				</h3>
				<div
					className="mt-2.5 flex items-start gap-3 rounded-lg px-4 py-3"
					style={paperCard}
				>
					<p className="min-w-0 flex-1 font-mono text-[12.5px] leading-[1.65] text-slate-800">
						{STARTER_PROMPT}
					</p>
					<CopyButton
						tone="light"
						value={STARTER_PROMPT}
						label="Copy prompt"
					/>
				</div>
			</div>
		</div>
	);
}
