"use client";

import type { BoundaryScale as Scale } from "@/lib/conversion/useBoundaryScale";
import {
	SCALE_GEOGRAPHIES,
	SCALE_TARGETS,
	type ScaleGeography,
	type ScaleNotch,
} from "@/lib/conversion/types";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle, panelTheme } from "@/lib/ui/panelTheme";
import GlassOverlays from "../panels/GlassOverlays";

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

/**
 * A vertical scale beside the legend that moves the map between boundary sets,
 * largest areas at the top. Notches can show published data or conversions.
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
			className={`pointer-events-auto rounded-md w-fit ml-auto relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
			role="radiogroup"
			aria-label="Boundary scale"
			aria-busy={scale.checkingAvailability || scale.loading || undefined}
		>
			<GlassOverlays isDark={isDark} />
			<div
				className={`relative ${theme.section} p-1 text-xs`}
				style={{ zIndex: 1 }}
			>
				<div className="relative">
					{/* The track the notches sit on. */}
					<div
						className={`absolute right-[13px] top-3 bottom-3 w-px ${isDark ? "bg-white/20" : "bg-gray-500/30"}`}
					/>
					{rows.map(({ geography, converted }) => {
						const isPublished = !converted;
						const switchable =
							years !== undefined &&
							geography === scale.published;
						const notch = isPublished
							? undefined
							: notchOf.get(geography);
						const disabled =
							!isPublished &&
							notch?.state !== "estimated" &&
							notch?.state !== "exact";
						const isCurrent =
							geography === scale.current &&
							converted === scale.converted;
						const estimated =
							notch?.state === "estimated" ? notch : null;
						const coverage =
							notch && notch.state !== "unavailable"
								? notch.coverage
								: 1;
						const partial = coverage < PARTIAL_COVERAGE;
						const note = isPublished
							? "published"
							: partial
								? `partial, ${percent(coverage)} of areas`
								: estimated
									? `estimated, ${percent(estimated.exactShare)} exact`
									: null;
						return (
							<div
								key={geography}
								className="flex flex-col items-end"
							>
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
									onClick={() =>
										scale.select(geography, converted)
									}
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
										{note && (
											<span
												className={`block text-[10px] ${theme.textMuted}`}
											>
												{note}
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
			</div>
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
			className={`-mt-0.5 mb-1 mr-[30px] flex rounded-sm border text-[10px] leading-none ${isDark ? "border-white/20" : "border-gray-500/30"}`}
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
						className={`cursor-pointer px-1 py-0.5 transition-colors ${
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
