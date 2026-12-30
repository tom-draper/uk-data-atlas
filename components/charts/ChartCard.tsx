"use client";

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from "react";
import { ChartLoadingBackground } from "@/components/charts/ChartLoadingPlaceholder";
import { useIsDark } from "@/lib/context/ThemeContext";
import { usePanelContext } from "@/lib/context/PanelContext";
import { useInCardSection } from "@/components/charts/CardSectionContext";
import { estimateLabel } from "@/components/charts/estimateLabel";
import {
	cardClass,
	chartHeadingClass,
	useCardAccent,
} from "@/lib/cards/useCardAccent";
import { toChartTitleCase } from "@/lib/cards/titleCase";
import { geographyNoun } from "@/lib/places/labels";
import {
	useObserveCard,
	usePrefetchCard,
} from "@/components/charts/ViewportGatedChart";

/** How long the pointer rests on a card before its map data is read ahead. */
const PREFETCH_INTENT_MS = 80;

interface ChartCardProps {
	heading: ReactNode;
	/** The heading under a section title that already says the rest. */
	sectionHeading?: string;
	headingClassName?: string;
	headingTitle?: string;
	estimateNote?: string;
	headerClassName?: string;
	headerEnd?: ReactNode;
	accent: string | null;
	isActive: boolean;
	onClick: () => void;
	children: ReactNode;
	background?: ReactNode;
	style?: CSSProperties;
	activeStyle?: CSSProperties;
	title?: string;
	coverage?: string;
	boundaries?: {
		boundaryType?: string;
		geography?: string;
		boundaryYear?: number;
	} | null;
	minHeightClassName?: string;
}

function useActiveHeightFloor(isActive: boolean) {
	const cardRef = useRef<HTMLButtonElement>(null);
	const [heightFloor, setHeightFloor] = useState<number | null>(null);

	useEffect(() => {
		if (!isActive) {
			setHeightFloor(null);
			return;
		}
		if (typeof ResizeObserver === "undefined") return;

		const card = cardRef.current;
		if (!card) return;
		const observer = new ResizeObserver(([entry]) => {
			const borderBox = Array.isArray(entry.borderBoxSize)
				? entry.borderBoxSize[0]
				: entry.borderBoxSize;
			const height =
				borderBox?.blockSize ?? card.getBoundingClientRect().height;
			setHeightFloor((current) =>
				current === null || height > current ? height : current,
			);
		});
		observer.observe(card);
		return () => observer.disconnect();
	}, [isActive]);

	return { cardRef, heightFloor };
}

/** How much of the selected area's converted figures is estimated. */
const areaEstimateNote = (share: number | undefined) => {
	if (share === undefined) return "";
	if (share === 0) return " This area's figures carry over exactly.";
	if (share >= 0.995) return " This area's figures are estimated.";
	const percent = Math.round(share * 100);
	return ` ${percent < 1 ? "Under 1" : `About ${percent}`}% of this area's figures are estimated.`;
};

export function ChartCard({
	heading,
	sectionHeading,
	headingClassName,
	headingTitle,
	estimateNote,
	headerClassName,
	headerEnd,
	accent,
	isActive,
	onClick,
	children,
	background,
	style: customStyle,
	activeStyle,
	title,
	coverage,
	boundaries,
	minHeightClassName = "min-h-20",
}: ChartCardProps) {
	const isDark = useIsDark();
	const inSection = useInCardSection();
	const { converted, estimatedShare, selectedArea } = usePanelContext();
	const conversionNote =
		isActive && converted
			? `Figures converted from the published boundaries.${areaEstimateNote(estimatedShare)}`
			: undefined;
	const markerNote = [conversionNote, estimateNote].filter(Boolean).join(" ");
	const { style, onMouseEnter, onMouseLeave, isHovered } = useCardAccent(
		accent,
		isActive,
		isDark,
	);
	const { cardRef, heightFloor } = useActiveHeightFloor(isActive);
	// Lets a viewport-gated chart see whether this card is near view.
	const observeCard = useObserveCard();
	const ref = useCallback(
		(card: HTMLButtonElement | null) => {
			cardRef.current = card;
			const unobserve = card ? observeCard?.(card) : undefined;
			return () => {
				cardRef.current = null;
				unobserve?.();
			};
		},
		[cardRef, observeCard],
	);
	// Reads ahead what the map waits on if this card is picked, once the
	// pointer rests on it, so sweeping across the panel reads nothing.
	const prefetch = usePrefetchCard();
	const prefetchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const cancelPrefetch = () => clearTimeout(prefetchTimer.current);
	useEffect(() => cancelPrefetch, []);
	const handleMouseEnter = () => {
		onMouseEnter();
		if (!prefetch || isActive) return;
		cancelPrefetch();
		prefetchTimer.current = setTimeout(prefetch, PREFETCH_INTENT_MS);
	};
	const handleMouseLeave = () => {
		cancelPrefetch();
		onMouseLeave();
	};
	const shownHeading = (inSection && sectionHeading) || heading;
	const displayHeading =
		typeof shownHeading === "string"
			? toChartTitleCase(shownHeading)
			: shownHeading;
	const geography = boundaries?.geography ?? boundaries?.boundaryType;
	const boundaryLabel =
		geography && boundaries?.boundaryYear
			? `${boundaries.boundaryYear} ${geographyNoun(geography)} boundaries`
			: undefined;
	const coverageLine = [coverage, boundaryLabel].filter(Boolean).join(" · ");

	return (
		<button
			ref={ref}
			type="button"
			onClick={onClick}
			style={{
				...style,
				...customStyle,
				...(isActive || isHovered ? activeStyle : {}),
				...(isActive && heightFloor !== null
					? { minHeight: heightFloor }
					: {}),
			}}
			className={cardClass(isActive, isDark, minHeightClassName)}
			data-active={isActive}
			title={
				[title, coverageLine].filter(Boolean).join("\n") || undefined
			}
			onMouseEnter={handleMouseEnter}
			onMouseLeave={handleMouseLeave}
		>
			<ChartLoadingBackground />
			{background}
			<div className="relative z-10 flex flex-col flex-1">
				<div
					className={[
						"flex items-baseline shrink-0 gap-1.5",
						headerClassName ?? "mb-1.5",
					]
						.filter(Boolean)
						.join(" ")}
				>
					<h3
						className={[chartHeadingClass(isDark), headingClassName]
							.filter(Boolean)
							.join(" ")}
						title={headingTitle}
					>
						{displayHeading}
					</h3>
					{markerNote && (
						<span
							className={`min-w-0 shrink-[99999] truncate text-[10px] ${isDark ? "text-gray-400" : "text-gray-500"}`}
							title={markerNote}
						>
							{estimateNote
								? estimateLabel(estimateNote, selectedArea)
								: "Converted"}
						</span>
					)}
					{headerEnd && (
						<div className="ml-auto shrink-0">{headerEnd}</div>
					)}
				</div>
				{children}
			</div>
		</button>
	);
}
