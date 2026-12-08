import { describe, expect, it } from "vitest";
import {
	decodeCompactPayload,
	decodeDataColumns,
	encodeDataColumns,
} from "@uk-data-atlas/catalogue/compactPayload";

const edition = (data: Record<string, unknown>) => ({
	id: "edition",
	type: "population-lsoa",
	data,
	boundaryYear: 2021,
});

describe("data columns", () => {
	const objects = {
		edition: edition({
			A: { code: "A", name: "Alpha", value: 1 },
			B: { code: "B", name: "Beta", value: null },
		}),
	};
	const columns = {
		edition: {
			id: "edition",
			type: "population-lsoa",
			dataColumns: {
				codes: ["A", "B"],
				fields: ["code", "name", "value"],
				keyFields: ["code"],
				values: [
					["Alpha", "Beta"],
					[1, null],
				],
			},
			boundaryYear: 2021,
		},
	};

	it("writes uniform records as columns, leaving out the code", () => {
		expect(encodeDataColumns(objects)).toEqual(columns);
	});

	it("expands columns to the same records, keys and order", () => {
		const wire = JSON.parse(JSON.stringify(encodeDataColumns(objects)));
		expect(JSON.stringify(decodeDataColumns(wire))).toBe(
			JSON.stringify(objects),
		);
		expect(decodeCompactPayload(wire)).toEqual(objects);
	});

	it("leaves records that could not round trip as they are", () => {
		const uneven = {
			edition: edition({ A: { value: 1 }, B: { value: 2, extra: 3 } }),
		};
		const reordered = {
			edition: edition({ A: { a: 1, b: 2 }, B: { b: 2, a: 1 } }),
		};
		const scalars = { edition: edition({ A: 1, B: 2 }) };
		const empty = { edition: edition({}) };
		for (const payload of [uneven, reordered, scalars, empty])
			expect(encodeDataColumns(payload)).toEqual(payload);
	});

	it("passes a payload without columns through", () => {
		expect(decodeDataColumns(objects)).toEqual(objects);
		expect(decodeDataColumns(null)).toBeNull();
	});
});
