import { describe, expect, it } from "vitest";
import { sourceDir } from "@uk-data-atlas/datasets";
import { wasteStatisticsPart } from "@uk-data-atlas/datasets/build";

describe("wasteStatisticsPart", () => {
	it("reads authority rows as they are read from the ODS table", async () => {
		const parts = await wasteStatisticsPart(
			async (path, options, visit) => {
				expect(path).toBe(
					sourceDir(
						"waste",
						"LA_and_Regional_Spreadsheet_2024-25.ods",
					),
				);
				expect(options).toEqual({
					table: "Table_1",
					label: "Table_1",
					maxColumns: 32,
				});
				for (let index = 0; index < 4; index++) visit([]);
				const row = Array.from({ length: 32 }, () => "");
				row[0] = "2024-25";
				row[2] = "E06000001";
				row[4] = "Hartlepool";
				row[5] = "Collection";
				row[6] = "100";
				row[20] = "25";
				visit(row);
				// Counties report as disposal authorities.
				visit(
					Object.assign([...row], {
						2: "E10000003",
						4: "Cambridgeshire",
						5: "Disposal",
					}),
				);
				// Buckinghamshire reports on the code of the county it replaced.
				visit(
					Object.assign([...row], {
						2: "E10000002",
						4: "Buckinghamshire",
						5: "Unitary",
					}),
				);
				// Joint waste authorities have no area in the atlas.
				visit(
					Object.assign([...row], {
						2: "E50000001",
						4: "Greater Manchester",
						5: "Disposal",
					}),
				);
			},
		);

		expect(parts).toEqual([
			{
				key: "2025",
				records: [
					{
						code: "E06000001",
						name: "Hartlepool",
						values: [
							{ measure: "collected-waste", value: 100 },
							{ measure: "household-waste-recycled", value: 25 },
						],
					},
					{
						code: "E10000003",
						name: "Cambridgeshire",
						values: [
							{ measure: "collected-waste", value: 100 },
							{ measure: "household-waste-recycled", value: 25 },
						],
					},
					{
						code: "E06000060",
						name: "Buckinghamshire",
						values: [
							{ measure: "collected-waste", value: 100 },
							{ measure: "household-waste-recycled", value: 25 },
						],
					},
				],
			},
		]);
	});
});
