"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import type { BoundaryScale as Scale } from "@/lib/conversion/useBoundaryScale";
import {
	SCALE_GEOGRAPHIES,
	SCALE_TARGETS,
	type ScaleGeography,
	type ScaleNotch,
} from "@/lib/conversion/types";
import { useIsDark } from "@/lib/context/ThemeContext";
import { panelTheme } from "@/lib/ui/panelTheme";
import { useDismiss } from "@/lib/ui/useDismiss";
import { menuClass } from "../panels/GlassBox";

const LABELS: Record<ScaleGeography, string> = {
	countyAndUnitaryAuthority: "Upper tier",
	ceremonialCounty: "County",
	itl1: "ITL1",
	itl2: "ITL2",
	itl3: "ITL3",
	localAuthority: "Local authority",
	constituency: "Constituency",
	ward: "Ward",
	lsoa: "LSOA",
};

/** The areas on the map, as the closed menu names them. */
const PLURALS: Record<ScaleGeography, string> = {
	countyAndUnitaryAuthority: "Upper tier",
	ceremonialCounty: "Counties",
	itl1: "ITL1 regions",
	itl2: "ITL2 regions",
	itl3: "ITL3 regions",
	localAuthority: "Local authorities",
	constituency: "Constituencies",
	ward: "Wards",
	lsoa: "LSOAs",
};

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Below this share of target areas covered, a notch is marked partial. */
const PARTIAL_COVERAGE = 0.5;

/** Hover text explaining how a notch's values were reached. */
const describe = (
	isPublished: boolean,
	notch: ScaleNotch | undefined,
	checkingAvailability: boolean | undefined,
): string => {
	if (isPublished) return "Published on these boundaries";
	if (checkingAvailability) return "Checking conversion availability";
	if (!notch) return "No conversion onto these boundaries";
	if (notch.state === "unavailable") return notch.reason;
	const how = notch.rules.includes("latest")
		? notch.geography === "ward"
			? "Each ward's latest result in the four years to this one"
			: notch.geography === "itl1" || notch.geography === "itl2"
				? "Each ward's latest result in the four years to this one, summed. Regions with over 11% of wards lacking one are left empty, the rest are drawn from the wards that have one"
				: "Each ward's latest result in the four years to this one, summed. Areas with a ward lacking one are left empty"
		: notch.state === "exact"
			? "Areas nest exactly, values are summed"
			: notch.rules.includes("modelled")
				? `Estimated by a model: ${notch.bases.join(", ")}`
				: `${percent(notch.exactShare)} of the value is carried exactly, the rest is split by ${notch.bases.join(", ") || "population"}`;
	if (notch.coverage >= 1) return how;
	const covered = `${how}. ${percent(notch.coverage)} of areas covered`;
	return notch.coverage < PARTIAL_COVERAGE && !notch.rules.includes("latest")
		? `${covered}. The rest cross the source boundaries and are left empty`
		: covered;
};

/** The areas the map is drawn by, opening the scale that changes them. */
export function BoundaryMenu({
	scale,
	below = false,
}: {
	scale: Scale;
	/** Opens under its button, for a legend at the top of the screen. */
	below?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, ref, close);
	const isDark = useIsDark();
	const theme = panelTheme(isDark);
	return (
		<div ref={ref} className="relative shrink-0">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${isDark ? "border-white/15 hover:bg-white/10" : "border-slate-900/15 hover:bg-slate-900/6"}`}
			>
				<span className={`max-md:hidden ${theme.text}`}>Areas:</span>
				<span
					className={`font-semibold ${scale.loading ? "animate-pulse" : ""}`}
				>
					{PLURALS[scale.current]}
				</span>
				<ChevronDown
					className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
				/>
			</button>
			<div
				hidden={!open}
				className={`absolute right-0 z-20 max-h-[60vh] w-60 overflow-y-auto p-1.5 ${below ? "top-full mt-2" : "bottom-full mb-2"} ${menuClass(isDark)}`}
			>
				<BoundaryScale scale={scale} />
			</div>
		</div>
	);
}

/**
 * Moves the map between boundary sets, largest areas at the top. Notches can
 * show published data or conversions.
 */
export default function BoundaryScale({ scale }: { scale: Scale }) {
	const isDark = useIsDark();
	const theme = panelTheme(isDark);
	const notchOf = new Map<ScaleGeography, ScaleNotch>(
		scale.notches.map((notch) => [notch.geography, notch]),
	);
	const published = new Set([
		scale.published,
		...(scale.publishedAlternatives ?? []),
	]);
	// A conversion onto the published geography is a newer vintage of its
	// boundaries. It shares the published notch, with a year switch beside
	// it, so the scale stays ordered by area size.
	const vintage = notchOf.get(scale.published);
	const hasVintage =
		vintage?.state === "exact" || vintage?.state === "estimated";
	const years = hasVintage
		? {
				published: scale.publishedYear,
				latest: SCALE_TARGETS[vintage.geography].boundaryYear,
			}
		: undefined;
	// The vintage drawn, or offered next, on the published notch.
	const onVintage =
		hasVintage && scale.current === scale.published && scale.converted;
	const rows = [...SCALE_GEOGRAPHIES].reverse().map((geography) => ({
		geography,
		converted:
			geography === scale.published
				? onVintage
				: !published.has(geography),
	}));

	return (
		<div
			role="radiogroup"
			aria-label="Boundary scale"
			aria-busy={scale.checkingAvailability || scale.loading || undefined}
			className="relative text-[13px]"
		>
			{/* The track the notches sit on. */}
			<div
				className={`absolute left-[16px] top-4 bottom-4 w-px ${isDark ? "bg-white/20" : "bg-gray-500/30"}`}
			/>
			{rows.map(({ geography, converted }) => {
				const isPublished = !converted;
				const switchable =
					years !== undefined && geography === scale.published;
				const notch = isPublished ? undefined : notchOf.get(geography);
				const disabled =
					!isPublished &&
					notch?.state !== "estimated" &&
					notch?.state !== "exact";
				const isCurrent =
					geography === scale.current &&
					converted === scale.converted;
				const estimated = notch?.state === "estimated" ? notch : null;
				const coverage =
					notch && notch.state !== "unavailable" ? notch.coverage : 1;
				const partial = coverage < PARTIAL_COVERAGE;
				const note = isPublished
					? "published"
					: partial
						? `partial, ${percent(coverage)} of areas`
						: estimated
							? `estimated, ${percent(estimated.exactShare)} exact`
							: null;
				return (
					<div key={geography}>
						<button
							type="button"
							role="radio"
							aria-checked={isCurrent}
							disabled={disabled}
							title={describe(
								isPublished,
								notch,
								scale.checkingAvailability,
							)}
							onClick={() => scale.select(geography, converted)}
							className={`relative flex w-full items-center gap-2.5 rounded-md px-2 py-1 transition-colors ${disabled ? "cursor-not-allowed opacity-40" : `cursor-pointer ${theme.hover}`} ${isCurrent ? theme.heading : theme.text}`}
						>
							<span
								className={`relative z-10 flex size-[18px] items-center justify-center rounded-full border transition-all ${
									isCurrent
										? isDark
											? "border-white/60 bg-[#3a3d4b]"
											: "border-gray-600 bg-white"
										: isDark
											? "border-white/30 bg-[#191b26]"
											: "border-gray-400 bg-white"
								} ${estimated ? "border-dashed" : ""}`}
							>
								{isCurrent && (
									<span
										className={`size-2 rounded-full ${isDark ? "bg-white" : "bg-gray-700"} ${scale.loading ? "animate-pulse" : ""}`}
									/>
								)}
							</span>
							<span className="text-left leading-tight">
								<span
									className={isCurrent ? "font-medium" : ""}
								>
									{LABELS[geography]}
								</span>
								{note && (
									<span
										className={`block text-[11px] ${theme.textMuted}`}
									>
										{note}
									</span>
								)}
							</span>
						</button>
						{switchable && (
							<VintageSwitch
								years={years}
								latest={converted}
								isDark={isDark}
								onSelect={(latest) =>
									scale.select(geography, latest)
								}
							/>
						)}
					</div>
				);
			})}
		</div>
	);
}

/**
 * Picks between the published boundaries and their newer vintage on the
 * published notch.
 */
function VintageSwitch({
	years,
	latest,
	isDark,
	onSelect,
}: {
	years: { published?: number; latest?: number };
	latest: boolean;
	isDark: boolean;
	onSelect: (latest: boolean) => void;
}) {
	const options = [
		{ latest: false, label: years.published ?? "Published" },
		{ latest: true, label: years.latest ?? "Latest" },
	];
	return (
		<span
			className={`mb-1 ml-9 flex w-fit rounded-sm border text-[11px] leading-none ${isDark ? "border-white/20" : "border-gray-500/30"}`}
			role="group"
			aria-label="Boundary vintage"
		>
			{options.map((option) => {
				const active = option.latest === latest;
				return (
					<button
						key={String(option.latest)}
						type="button"
						aria-pressed={active}
						title={
							option.latest
								? "Converted onto the newer boundaries"
								: "Published on these boundaries"
						}
						onClick={() => onSelect(option.latest)}
						className={`cursor-pointer px-1.5 py-1 transition-colors ${
							active
								? isDark
									? "bg-white/25 text-white"
									: "bg-gray-700/15 text-gray-900"
								: isDark
									? "text-white/60 hover:bg-white/10"
									: "text-gray-600 hover:bg-gray-500/10"
						}`}
					>
						{option.label}
					</button>
				);
			})}
		</span>
	);
}
