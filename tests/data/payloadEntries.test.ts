import { describe, expect, it } from "vitest";
import {
	joinPayloadEntries,
	payloadEntries,
} from "@/lib/data/payloadEntries.server";

const pick = (text: string, keys: string[]) => {
	const json = Buffer.from(text);
	return joinPayloadEntries(payloadEntries(json), keys, (start, end) =>
		json.subarray(start, end),
	).toString();
};

describe("payload entries", () => {
	it("cuts out entries of every kind of value", () => {
		const payload = {
			text: 'a "quoted", {brace} and \\',
			number: -1.5e-7,
			none: null,
			list: [1, [2, { deep: "]" }], "é"],
			record: { text: "nested", inner: { list: [] } },
			empty: {},
		};
		const text = JSON.stringify(payload);
		for (const [key, value] of Object.entries(payload))
			expect(pick(text, [key])).toBe(JSON.stringify({ [key]: value }));
		expect(pick(text, Object.keys(payload))).toBe(text);
	});
	it("orders entries as the parsed payload would", () => {
		expect(pick('{"le":1,"2024":2,"2019":3}', ["le", "2019", "2024"])).toBe(
			'{"2019":3,"2024":2,"le":1}',
		);
	});
	it("does not take a nested key for an entry", () => {
		expect(pick('{"a":{"b":1},"c":"b"}', ["b"])).toBe("{}");
	});
	it("holds nothing for an empty payload", () => {
		expect(pick("{}\n", ["a"])).toBe("{}");
	});
	it("refuses a payload that is not an object", () => {
		expect(() => payloadEntries(Buffer.from("[1]"))).toThrow(
			"not an object",
		);
	});
});
