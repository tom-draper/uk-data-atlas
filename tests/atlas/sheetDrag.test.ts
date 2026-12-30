import { expect, it } from "vitest";
import { isVerticalDrag, opensOnRelease } from "@/lib/ui/sheetDrag";

it("drags only on a clear move up or down", () => {
	expect(isVerticalDrag(0, 3)).toBe(false);
	expect(isVerticalDrag(20, 10)).toBe(false);
	expect(isVerticalDrag(4, -12)).toBe(true);
});

it("settles by a flick, or else on the nearer side", () => {
	expect(opensOnRelease(100, 500, 0)).toBe(false);
	expect(opensOnRelease(300, 500, 0)).toBe(true);
	expect(opensOnRelease(100, 500, 1)).toBe(true);
	expect(opensOnRelease(400, 500, -1)).toBe(false);
});
