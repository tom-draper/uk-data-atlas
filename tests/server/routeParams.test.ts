import { describe, expect, it } from "vitest";
import { decodeParam } from "@/lib/helpers/routeParams";

describe("decodeParam", () => {
	it("decodes escapes left in a segment", () => {
		expect(decodeParam("WA3%205DW")).toBe("WA3 5DW");
		expect(decodeParam("E08000025")).toBe("E08000025");
	});

	it.each(["%", "%E0%A4%A", "100%"])(
		"answers 404 for %s rather than throwing",
		(value) => {
			let thrown: unknown;
			try {
				decodeParam(value);
			} catch (error) {
				thrown = error;
			}
			expect(thrown).toBeInstanceOf(Error);
			expect((thrown as { digest?: string }).digest).toMatch(/;404$/);
		},
	);
});
