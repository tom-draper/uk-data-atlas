"use client";

import { useIsDark } from "@/lib/context/ThemeContext";

/** The clicked area's mark, the same on every card and on the legend. */
export const tickClass = (isDark: boolean) =>
	isDark
		? "bg-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
		: "bg-slate-900/70 shadow-[0_0_0_1px_rgba(255,255,255,0.7)]";

/**
 * Where the clicked area sits on a bar that shows the hovered one. Placed in a
 * `relative` wrapper around the bar, outside anything that clips its overflow.
 */
export function CompareTick({ position }: { position: number }) {
	const isDark = useIsDark();
	return (
		<span
			aria-hidden
			data-compare-tick=""
			className={`absolute -inset-y-[3px] z-10 w-0.5 -translate-x-1/2 rounded-full pointer-events-none ${tickClass(isDark)}`}
			style={{ left: `${Math.max(0, Math.min(100, position))}%` }}
		/>
	);
}

/** The clicked area's figure or name beside the tick that stands for it. */
export function CompareLabel({
	children,
	className = "",
}: {
	children: string;
	className?: string;
}) {
	const isDark = useIsDark();
	return (
		<span
			data-compare-label=""
			className={`inline-flex min-w-0 items-center gap-1 text-[10px] leading-none ${isDark ? "text-gray-300" : "text-gray-600"} ${className}`}
		>
			<span
				aria-hidden
				className={`h-2.5 w-0.5 shrink-0 rounded-full ${tickClass(isDark)}`}
			/>
			<span className="truncate">{children}</span>
		</span>
	);
}

/**
 * The clicked area's shares as a thin strip under the hovered area's bar. It
 * hangs below its `relative` wrapper, so the card never changes height.
 */
export function CompareStrip({
	parts,
}: {
	parts: ReadonlyArray<{ key: string; color: string; pct: number }>;
}) {
	return (
		<div
			aria-hidden
			data-compare-strip=""
			className="absolute inset-x-0 top-full mt-0.5 flex h-1 overflow-hidden rounded-xs opacity-80 pointer-events-none"
		>
			{parts.map(({ key, color, pct }) => (
				<div
					key={key}
					style={{ width: `${pct}%`, backgroundColor: color }}
				/>
			))}
		</div>
	);
}
