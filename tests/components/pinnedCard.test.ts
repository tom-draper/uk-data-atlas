import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ChartCard } from "@/components/charts/ChartCard";
import { CardRowContext } from "@/components/charts/CardPlacementContext";
import { PinnedCard } from "@/components/charts/PinnedCard";
import { PlaceFigure } from "@/components/charts/PlaceFigure";
import { PanelContext } from "@/lib/context/PanelContext";
import type { SelectedArea } from "@/lib/types";

const ward = (name: string) =>
	({ type: "ward", code: name, name }) as unknown as SelectedArea;

const card = createElement(
	ChartCard,
	{
		heading: "House price",
		accent: null,
		isActive: true,
		onClick: () => {},
		half: true,
		footEnd: "2022",
	} as unknown as Parameters<typeof ChartCard>[0],
	createElement(PlaceFigure, { value: "£228,499" }),
);

const pinned = (
	selectedArea: SelectedArea | null,
	comparedArea: SelectedArea | null = null,
) =>
	renderToStaticMarkup(
		createElement(
			PanelContext.Provider,
			{
				value: {
					selectedArea,
					comparedArea,
					selectedLocation: "Greater Manchester",
				},
			},
			createElement(PinnedCard, { children: card }),
		),
	);

it("sets the place's figure beside a hovered area's only", () => {
	expect(pinned(null)).not.toContain("Greater Manchester £228,499");
	expect(pinned(ward("Flixton"))).toContain("Greater Manchester £228,499");
});

it("names the clicked area while another is hovered", () => {
	expect(pinned(ward("Flixton"))).toContain("On the map");
	const comparing = pinned(ward("Flixton"), ward("Priory"));
	expect(comparing).toContain("Priory");
	expect(comparing).not.toContain("On the map");
});

it("makes a small card half a row wide in the panel, never when pinned", () => {
	const inRow = renderToStaticMarkup(
		createElement(CardRowContext.Provider, { value: true }, card),
	);
	expect(inRow).toContain("basis-[calc(50%-0.25rem)]");
	expect(inRow).toContain("2022");
	expect(pinned(null)).not.toContain("basis-");
});
