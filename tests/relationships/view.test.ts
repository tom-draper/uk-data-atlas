import { expect, it } from "vitest";
import {
	DEFAULT_VIEW,
	readView,
	viewQuery,
	withMeasure,
	type View,
} from "@/lib/relationships/view";

const known = {
	regions: new Set(["london", "wales"]),
	councils: new Set(["E08000035"]),
};
const read = (query: string) => readView(new URLSearchParams(query), known);

it("opens on the first suggestion with a clean address", () => {
	expect(read("")).toEqual(DEFAULT_VIEW);
	expect(viewQuery(DEFAULT_VIEW)).toBe("");
});

it("returns to a shared view", () => {
	const views: View[] = [
		{ x: "pay", y: "leave", region: "wales", council: "E08000035" },
		{ x: "pay", y: "leave" },
	];
	for (const view of views) expect(read(viewQuery(view))).toEqual(view);
});

it("ignores what it does not know", () => {
	expect(read("x=pay&y=nonsense&region=mars&council=E1")).toEqual(
		DEFAULT_VIEW,
	);
	expect(read("x=pay&y=pay")).toEqual(DEFAULT_VIEW);
});

it("swaps the axes when a measure is picked on the other one", () => {
	const view: View = { x: "pay", y: "leave" };
	expect(withMeasure(view, "x", "leave")).toEqual({ x: "leave", y: "pay" });
	expect(withMeasure(view, "x", "degree")).toEqual({
		x: "degree",
		y: "leave",
	});
});
