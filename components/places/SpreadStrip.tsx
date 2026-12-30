import { SPREAD_SLOTS, type Spread } from "@/lib/places/spread";

const SHADE_OPACITY = [0.35, 0.65, 1];

/** Two bold lines nearer than this along the scale would hide each other. */
const OVERLAP = 0.02;

/** Said beside strips whose scale stops short of the highest value. */
export const CAPPED_NOTE =
	"Where a few areas are far above the rest, they are drawn together at the right-hand end.";

type Marker = { position: number; colour?: string };

/** Lines for every area along the scale of values, with one or two in bold. */
export function SpreadStrip({
	spread,
	markers,
}: {
	spread: Spread;
	markers: readonly [Marker] | readonly [Marker, Marker];
}) {
	const [first, second] = markers;
	const overlap =
		second !== undefined &&
		Math.abs(first.position - second.position) < OVERLAP;
	return (
		<div aria-hidden className="relative mb-1.5 h-4">
			<svg
				className="absolute inset-x-0 top-1/2 h-2.5 w-full -translate-y-1/2 overflow-visible stroke-slate-400"
				viewBox={`0 0 ${SPREAD_SLOTS} 1`}
				preserveAspectRatio="none"
			>
				{spread.shades.map(
					(slots, shade) =>
						slots.length > 0 && (
							<path
								key={shade}
								d={slots.map((slot) => `M${slot} 0v1`).join("")}
								opacity={SHADE_OPACITY[shade]}
								vectorEffect="non-scaling-stroke"
							/>
						),
				)}
			</svg>
			{markers.map(({ position, colour }, index) => (
				<span
					key={index}
					className={`absolute w-[3px] -translate-x-1/2 rounded-full bg-slate-900 ring-2 ring-white ${
						// Overlapping lines take the top and bottom halves.
						!overlap
							? "inset-y-0"
							: index === 0
								? "top-0 h-1/2"
								: "bottom-0 h-1/2"
					}`}
					style={{ left: `${position * 100}%`, background: colour }}
				/>
			))}
		</div>
	);
}
