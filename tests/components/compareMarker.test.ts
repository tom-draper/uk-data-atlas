import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartCardValueBar } from "@/components/charts/ChartCardValueBar";
import {
	CompareLabel,
	CompareStrip,
	CompareTick,
} from "@/components/charts/CompareMarker";

describe("CompareTick", () => {
	it("stays on the bar when the figure is past its end", () => {
		const at = (position: number) =>
			renderToStaticMarkup(createElement(CompareTick, { position }));
		expect(at(40)).toContain("left:40%");
		expect(at(140)).toContain("left:100%");
		expect(at(-5)).toContain("left:0%");
	});
});

describe("CompareLabel", () => {
	it("writes the clicked area's figure beside its tick", () => {
		const html = renderToStaticMarkup(
			createElement(CompareLabel, { children: "£250,000" }),
		);
		expect(html).toContain("£250,000");
		expect(html).toContain('aria-hidden="true"');
	});
});

describe("CompareStrip", () => {
	it("draws each share in its own colour", () => {
		const html = renderToStaticMarkup(
			createElement(CompareStrip, {
				parts: [
					{ key: "a", color: "#ff0000", pct: 60 },
					{ key: "b", color: "#0000ff", pct: 40 },
				],
			}),
		);
		expect(html).toContain("width:60%;background-color:#ff0000");
		expect(html).toContain("width:40%;background-color:#0000ff");
	});
});

describe("ChartCardValueBar", () => {
	it("marks a second area only when there is one to compare", () => {
		const bar = (comparedWidth?: number) =>
			renderToStaticMarkup(
				createElement(ChartCardValueBar, {
					hasData: true,
					value: "30",
					barWidth: 30,
					comparedWidth,
				}),
			);
		expect(bar(55)).toContain("data-compare-tick");
		expect(bar(55)).toContain("left:55%");
		expect(bar()).not.toContain("data-compare-tick");
	});
});
