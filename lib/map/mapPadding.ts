export type MapPadding = {
	top: number;
	right: number;
	bottom: number;
	left: number;
};

/** The width from which the atlas shows its desktop panels, Tailwind's md. */
const DESKTOP_WIDTH = 768;

/** What the atlas's panels cover of the map at each edge, with a margin. */
const COVERED: Record<"desktop" | "mobile", MapPadding> = {
	desktop: { top: 40, right: 375, bottom: 150, left: 80 },
	mobile: { top: 200, right: 20, bottom: 230, left: 20 },
};

/** The most of either side of the map that padding may take. */
const MOST = 0.6;

/** The space to leave around a place so that no panel covers it. */
export function mapPadding({
	clientWidth: width,
	clientHeight: height,
}: Pick<HTMLElement, "clientWidth" | "clientHeight">): MapPadding {
	const { top, right, bottom, left } =
		COVERED[width >= DESKTOP_WIDTH ? "desktop" : "mobile"];
	const across = Math.min(1, (width * MOST) / (left + right));
	const down = Math.min(1, (height * MOST) / (top + bottom));
	return {
		top: top * down,
		right: right * across,
		bottom: bottom * down,
		left: left * across,
	};
}
