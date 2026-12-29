import { describe, expect, it } from "vitest";
import { barcodeOf } from "@/lib/download/barcode";

/** Bar and space widths in turn, as printed. */
const widthsOf = (text: string) => {
	const { bars, width } = barcodeOf(text);
	return bars
		.flatMap((bar, index) => {
			const end = bar.at + bar.width;
			return [bar.width, (bars[index + 1]?.at ?? width) - end];
		})
		.slice(0, -1)
		.join("");
};

describe("barcodeOf", () => {
	it("prints an area code as Code 128", () => {
		// Start B, E08000003, check digit 72, stop. Read back with zbarimg.
		expect(widthsOf("E08000003")).toBe(
			"2112141321131231223112221231221231221231221231221231222211321224112331112",
		);
	});

	it("is 11 units a symbol, and 13 for the stop", () => {
		expect(barcodeOf("E08000003").width).toBe(11 * 11 + 13);
	});

	it("refuses letters it has no symbol for", () => {
		expect(() => barcodeOf("£")).toThrow("Can't encode £");
	});
});
