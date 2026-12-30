import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PinnedCard } from "@/components/charts/PinnedCard";
import { PanelContext } from "@/lib/context/PanelContext";
import type { SelectedArea } from "@/lib/types";

const render = (comparedArea: SelectedArea | null) =>
	renderToStaticMarkup(
		createElement(
			PanelContext.Provider,
			{
				value: {
					selectedArea: null,
					comparedArea,
					selectedLocation: "Salford",
				},
			},
			createElement(PinnedCard, { children: "card" }),
		),
	);

describe("PinnedCard", () => {
	it("names the clicked area the markers stand for", () => {
		const html = render({
			type: "ward",
			code: "E05013031",
			name: "Swinton South",
		} as SelectedArea);
		expect(html).toContain("On the Map");
		expect(html).toContain("Swinton South");
	});

	it("has no key while there is nothing to compare", () => {
		expect(render(null)).not.toContain("data-compare-label");
	});
});
