"use client";
import type { ReactNode } from "react";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle } from "@/lib/ui/panelTheme";
import GlassOverlays from "./GlassOverlays";

/** A glass panel that lets its menus open past its edges. */
export function GlassBox({
	className = "",
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	const isDark = useIsDark();
	return (
		<div
			className={`pointer-events-auto relative rounded-xl text-[13px] ${isDark ? "text-gray-100" : "text-gray-800"} ${className}`}
			style={glassStyle(isDark)}
		>
			<div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
				<GlassOverlays isDark={isDark} />
			</div>
			<div className="relative">{children}</div>
		</div>
	);
}

/** The look of a menu opened from a glass panel. */
export const menuClass = (isDark: boolean) =>
	`rounded-[10px] border shadow-xl ${
		isDark
			? "border-white/12 bg-[#191b26] text-gray-200"
			: "border-slate-900/10 bg-white text-gray-800"
	}`;
