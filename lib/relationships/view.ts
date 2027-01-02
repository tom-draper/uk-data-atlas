import { isMeasureId, SUGGESTIONS, type MeasureId } from "./measures";

/** What the page shows, held in its address so a view can be shared. */
export type View = {
	x: MeasureId;
	y: MeasureId;
	/** The highlighted region's id. */
	region?: string;
	/** The picked council's code. */
	council?: string;
};

const DEFAULT_REGION = "london";
const NO_REGION = "none";

export const DEFAULT_VIEW: View = {
	x: SUGGESTIONS[0]!.x,
	y: SUGGESTIONS[0]!.y,
	region: DEFAULT_REGION,
};

/** The view an address asks for, falling back wherever it is wrong. */
export function readView(
	params: Pick<URLSearchParams, "get">,
	known: { regions: ReadonlySet<string>; councils: ReadonlySet<string> },
): View {
	const x = params.get("x");
	const y = params.get("y");
	const region = params.get("region") ?? DEFAULT_REGION;
	const council = params.get("council") ?? "";
	return {
		...(isMeasureId(x) && isMeasureId(y) && x !== y
			? { x, y }
			: { x: DEFAULT_VIEW.x, y: DEFAULT_VIEW.y }),
		region:
			region === NO_REGION
				? undefined
				: known.regions.has(region)
					? region
					: DEFAULT_REGION,
		council: known.councils.has(council) ? council : undefined,
	};
}

/** The address of a view, without the parts that are as the page opens. */
export function viewQuery({ x, y, region, council }: View) {
	const params = new URLSearchParams();
	if (x !== DEFAULT_VIEW.x || y !== DEFAULT_VIEW.y) {
		params.set("x", x);
		params.set("y", y);
	}
	if (region !== DEFAULT_REGION) params.set("region", region ?? NO_REGION);
	if (council) params.set("council", council);
	const query = params.toString();
	return query ? `?${query}` : "";
}

/** Put a measure on one axis, moving it there if the other axis has it. */
export function withMeasure(view: View, axis: "x" | "y", id: MeasureId): View {
	const other = axis === "x" ? "y" : "x";
	return {
		...view,
		[axis]: id,
		[other]: view[other] === id ? view[axis] : view[other],
	};
}
