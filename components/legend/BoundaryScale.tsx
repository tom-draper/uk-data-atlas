"use client";

import type { BoundaryScale as Scale } from "@/lib/conversion/useBoundaryScale";
import {
	SCALE_GEOGRAPHIES,
	type ScaleGeography,
	type ScaleNotch,
} from "@/lib/conversion/types";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle, panelTheme } from "@/lib/ui/panelTheme";
import GlassOverlays from "../panels/GlassOverlays";

const LABELS: Record<ScaleGeography, string> = {
	localAuthority: "Local authority",
	constituency: "Constituency",
	ward: "Ward",
	lsoa: "LSOA",
};

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Hover text explaining how a notch's values were reached. */
const describe = (
	geography: ScaleGeography,
	published: ScaleGeography,
	notch: ScaleNotch | undefined,
): string => {
	if (geography === published) return "Published on these boundaries";
	if (!notch) return "No conversion onto these boundaries";
	if (notch.state === "unavailable") return notch.reason;
	const how =
		notch.state === "exact"
			? "Areas nest exactly, values are summed"
			: `${percent(notch.exactShare)} of the value is carried exactly, the rest is split by ${notch.bases.join(", ") || "population"}`;
	return notch.coverage < 1
		? `${how}. ${percent(notch.coverage)} of areas covered`
		: how;
};

/**
 * A vertical scale beside the legend that moves the map between boundary sets,
 * largest areas at the top. Each notch other than the published one is a
 * conversion from the published boundaries.
 */
export default function BoundaryScale({ scale }: { scale: Scale }) {
	const isDark = useIsDark();
	const theme = panelTheme(isDark);
	const notchOf = new Map<ScaleGeography, ScaleNotch>(
		scale.notches.map((notch) => [notch.geography, notch]),
	);
	const rows = [...SCALE_GEOGRAPHIES]
		.reverse()
		.filter(
			(geography) =>
				geography === scale.published || notchOf.has(geography),
		);

	return (
		<div
			className={`pointer-events-auto rounded-md w-fit ml-auto relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
			role="radiogroup"
			aria-label="Boundary scale"
		>
			<GlassOverlays isDark={isDark} />
			<div
				className={`relative ${theme.section} p-1 text-xs`}
				style={{ zIndex: 1 }}
			>
				<div
					className={`px-2 pt-0.5 pb-1 text-[10px] uppercase tracking-wide ${theme.textMuted}`}
				>
					Larger areas
				</div>
				<div className="relative">
					{/* The track the notches sit on. */}
					<div
						className={`absolute right-[13px] top-3 bottom-3 w-px ${isDark ? "bg-white/20" : "bg-gray-500/30"}`}
					/>
					{rows.map((geography) => {
						const notch = notchOf.get(geography);
						const isPublished = geography === scale.published;
						const disabled =
							!isPublished &&
							notch?.state !== "estimated" &&
							notch?.state !== "exact";
						const isCurrent = geography === scale.current;
						const estimated =
							notch?.state === "estimated" ? notch : null;
						return (
							<button
								type="button"
								key={geography}
								role="radio"
								aria-checked={isCurrent}
								disabled={disabled}
								title={describe(
									geography,
									scale.published,
									notch,
								)}
								onClick={() => scale.select(geography)}
								className={`relative flex w-full items-center justify-end gap-2 rounded-sm py-1 pl-2 pr-1 transition-colors ${disabled ? "cursor-not-allowed opacity-40" : `cursor-pointer ${theme.hover}`} ${isCurrent ? theme.heading : theme.text}`}
							>
								<span className="text-right leading-tight">
									<span
										className={
											isCurrent ? "font-medium" : ""
										}
									>
										{LABELS[geography]}
									</span>
									{(isPublished || estimated) && (
										<span
											className={`block text-[10px] ${theme.textMuted}`}
										>
											{isPublished
												? "published"
												: `estimated, ${percent(estimated!.exactShare)} exact`}
										</span>
									)}
								</span>
								<span
									className={`relative z-10 flex size-[18px] items-center justify-center rounded-full border transition-all ${
										isCurrent
											? isDark
												? "border-white/60 bg-white/25"
												: "border-gray-700/50 bg-white/80"
											: isDark
												? "border-white/25 bg-gray-900/60"
												: "border-gray-500/40 bg-white/50"
									} ${estimated ? "border-dashed" : ""}`}
								>
									{isCurrent && (
										<span
											className={`size-2 rounded-full ${isDark ? "bg-white" : "bg-gray-700"} ${scale.loading ? "animate-pulse" : ""}`}
										/>
									)}
								</span>
							</button>
						);
					})}
				</div>
				<div
					className={`px-2 pt-1 pb-0.5 text-[10px] uppercase tracking-wide ${theme.textMuted}`}
				>
					Smaller areas
				</div>
			</div>
		</div>
	);
}
