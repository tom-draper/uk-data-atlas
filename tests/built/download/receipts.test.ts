import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import {
	SHOWN,
	readReceipts,
	receiptSql,
	type ReceiptRow,
} from "@/lib/download/receipts.server";

const db = new DatabaseSync("data/build/atlas.sqlite", { readOnly: true });
afterAll(() => db.close());

describe("receipts", () => {
	it.each(SHOWN.map((shown) => [shown.measure, shown] as const))(
		"%s has the method and terms the receipt prints",
		(_measure, shown) => {
			const row = db.prepare(receiptSql(shown)).get() as unknown as
				ReceiptRow | undefined;
			expect(row).toMatchObject({
				method: shown.method,
				licences: "ogl-3.0",
				commercial_use: 1,
			});
			expect(row?.attribution).toContain("Open Government Licence v3.0");
		},
	);

	it("has a receipt for every figure shown", () => {
		expect(readReceipts()?.map(({ measure }) => measure)).toEqual(
			SHOWN.map(({ measure }) => measure),
		);
	});
});
