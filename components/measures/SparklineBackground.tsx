import { useId } from "react";
import type { Sparkline } from "@/lib/measures/series";

export type SparklineFade = Array<{ offset: string; opacity: number }>;

type Props = {
	sparkline: Sparkline;
	color: string;
	/** Opacity of the fill from the top of the card down. */
	fade: SparklineFade;
	strokeWidth: number;
	/** Mark where the latest value sits. */
	marker?: boolean;
	/** Where the series breaks, from 0 to 100 across, each drawn as a dashed line. */
	breaks?: readonly number[];
	/** Another area's line over the same periods and range, drawn faintly. */
	comparedPath?: string | null;
};

/** A line and soft fill that fill a chart card's background. */
export function SparklineBackground({
	sparkline,
	color,
	fade,
	strokeWidth,
	marker = false,
	breaks = [],
	comparedPath,
}: Props) {
	// A card can be on the page twice, pinned and in the list.
	const gradientId = useId();
	return (
		<svg
			className="absolute inset-0 size-full"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
		>
			<defs>
				<linearGradient
					id={gradientId}
					x1="0%"
					y1="0%"
					x2="0%"
					y2="100%"
				>
					{fade.map((stop) => (
						<stop
							key={stop.offset}
							offset={stop.offset}
							stopColor={color}
							stopOpacity={stop.opacity}
						/>
					))}
				</linearGradient>
			</defs>
			<path d={sparkline.areaPath} fill={`url(#${gradientId})`} />
			{comparedPath && (
				<path
					d={comparedPath}
					fill="none"
					className="stroke-current opacity-35"
					strokeWidth={1.25}
					strokeLinejoin="round"
					vectorEffect="non-scaling-stroke"
					data-compare-line=""
				/>
			)}
			<path
				d={sparkline.linePath}
				fill="none"
				stroke={color}
				strokeWidth={strokeWidth}
				strokeLinecap="round"
				strokeLinejoin="round"
				vectorEffect="non-scaling-stroke"
			/>
			{breaks.map((x) => (
				<line
					key={x}
					x1={x}
					x2={x}
					y1="0"
					y2="100"
					stroke={color}
					strokeOpacity={0.6}
					strokeWidth={1}
					strokeDasharray="2 2"
					vectorEffect="non-scaling-stroke"
					data-series-break=""
				/>
			))}
			{marker && (
				<circle
					cx={sparkline.last.x}
					cy={sparkline.last.y}
					r="2"
					fill={color}
					vectorEffect="non-scaling-stroke"
				/>
			)}
		</svg>
	);
}
