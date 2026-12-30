"use client";
import { useEffect, useRef } from "react";
import { quickMaps } from "@/lib/atlas/quickMaps";
import { useIsDark } from "@/lib/context/ThemeContext";
import type { ActiveViz } from "@/lib/types";

/** The maps people look for most, a tap away. */
export function QuickMaps({
	location,
	activeViz,
	setActiveViz,
}: {
	location: string;
	activeViz: ActiveViz;
	setActiveViz: (viz: ActiveViz) => void;
}) {
	const isDark = useIsDark();
	const row = useRef<HTMLDivElement>(null);
	const maps = quickMaps(location, activeViz);
	const shown = maps.find(({ current }) => current)?.slug;

	useEffect(() => {
		row.current
			?.querySelector("[aria-pressed=true]")
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [shown]);

	return (
		<div
			ref={row}
			role="group"
			aria-label="Quick maps"
			className="flex scroll-px-3 gap-1.5 overflow-x-auto px-3 pb-3 [scrollbar-width:none]"
		>
			{maps.map(({ slug, label, viz, current }) => (
				<button
					key={slug}
					type="button"
					aria-pressed={current}
					onClick={() => !current && setActiveViz(viz)}
					className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-[13px] whitespace-nowrap transition-colors ${
						current
							? isDark
								? "bg-white text-slate-900"
								: "bg-slate-800 text-white"
							: isDark
								? "bg-white/10 text-gray-200"
								: "bg-slate-900/7 text-slate-700"
					}`}
				>
					{label}
				</button>
			))}
		</div>
	);
}
