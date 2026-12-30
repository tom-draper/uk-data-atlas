import { createElement } from "react";
import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LifeExpectancyKind } from "@/components/legend/LegendSupplementalPanels";
it("offers an accessible selector for the existing life and healthy life datasets", () => {
	const html = renderToStaticMarkup(
		createElement(LifeExpectancyKind, {
			kind: "hle",
			onChange: () => {},
		}),
	);
	expect(html).toMatch(/aria-pressed="false"[^>]*>All years<\/button>/);
	expect(html).toMatch(/aria-pressed="true"[^>]*>Healthy years<\/button>/);
});
