import { describe, expect, it } from "vitest";
import { housePriceStatisticsParts } from "@uk-data-atlas/datasets/build";

const rows = [
	["Median price paid by ward"],
	[
		"Local authority code",
		"Local authority name",
		"Ward code",
		"Ward name",
		"Year ending Dec 2021",
		"Year ending Dec 2022",
	],
	["E08000006", "Salford", "E05000759", "Barton", "170000", "179500"],
	["E08000035", "Leeds", "E05013831", "Temple Newsam", "190000", "200000"],
	["E06000001", "Hartlepool", "E05008945", "Foggy Furze", "90000", "95000"],
];

const read = async (
	_path: string,
	_sheet: string,
	visit: (row: ReadonlyMap<number, string>) => void,
) => {
	for (const row of rows)
		visit(new Map(row.map((value, column) => [column, value])));
};

describe("housePriceStatisticsParts", () => {
	it("starts the median, mean and sales workbooks before any finishes", async () => {
		const started: string[] = [];
		let release: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const slowRead = async (
			path: string,
			_sheet: string,
			visit: (row: ReadonlyMap<number, string>) => void,
		) => {
			started.push(path);
			await gate;
			for (const values of rows)
				visit(new Map(values.map((value, index) => [index, value])));
		};

		const loading = housePriceStatisticsParts(slowRead);
		try {
			expect(started).toHaveLength(3);
		} finally {
			release!();
		}
		await loading;
	});

	it("keeps the publisher's code on a ward it moves for the map", async () => {
		const [part] = await housePriceStatisticsParts(read);
		const ward = part.records.find(({ code }) => code === "E05011412")!;

		// Temple Newsam was published under its 2021 code, for the same ground.
		expect(ward.parents).toMatchObject({
			ladCode: { code: "E08000035", name: "Leeds" },
			sourceWardCode: { code: "E05013831" },
		});
		expect(ward.values).toContainEqual(
			expect.objectContaining({
				measure: "house-price-median",
				value: 200000,
				period: expect.objectContaining({ label: "2022" }),
			}),
		);
	});

	it("adds no source code where the ward was not moved", async () => {
		const [part] = await housePriceStatisticsParts(read);
		const ward = part.records.find(({ code }) => code === "E05000759")!;
		expect(ward.parents).not.toHaveProperty("sourceWardCode");
	});
});
