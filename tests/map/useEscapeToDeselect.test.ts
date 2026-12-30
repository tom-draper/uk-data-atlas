import { expect, it } from "vitest";
import { escapeIsForMap } from "@/lib/map/useEscapeToDeselect";

it("takes Escape for the map unless a search box has used it", () => {
	const press = (key: string, defaultPrevented = false) =>
		escapeIsForMap({ key, defaultPrevented });
	expect(press("Escape")).toBe(true);
	expect(press("Enter")).toBe(false);
	expect(press("Escape", true)).toBe(false);
});
