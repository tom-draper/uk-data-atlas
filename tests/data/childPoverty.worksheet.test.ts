import { describe, expect, it } from "vitest";
import { childPovertyStatisticsParts } from "@uk-data-atlas/datasets/build";
import { odsTableRows } from "@uk-data-atlas/datasets";

const worksheet = `
<table:table table:name="7_BHC_Relative_LA">
	<table:table-row><table:table-cell><text:p>Heading</text:p></table:table-cell></table:table-row>
	<table:table-row>
		<table:table-cell><text:p>Hartlepool</text:p></table:table-cell>
		<table:table-cell><text:p>E06000001</text:p></table:table-cell>
		<table:table-cell office:value="4538"><text:p>4,538</text:p></table:table-cell>
		<table:table-cell office:value="5215"><text:p>5,215</text:p></table:table-cell>
		<table:table-cell office:value="4994"><text:p>4,994</text:p></table:table-cell>
		<table:table-cell office:value="5041"><text:p>5,041</text:p></table:table-cell>
		<table:table-cell office:value="0.257665228"><text:p>25.8%</text:p></table:table-cell>
		<table:table-cell office:value="0.292944613"><text:p>29.3%</text:p></table:table-cell>
		<table:table-cell office:value="0.275197002"><text:p>27.5%</text:p></table:table-cell>
		<table:table-cell office:value="0.271839948"><text:p>27.2%</text:p></table:table-cell>
	</table:table-row>
</table:table>`;

describe("childPovertyStatisticsParts", () => {
	it("extracts annual local-authority counts and rates from the official ODS worksheet", async () => {
		const datasets = await childPovertyStatisticsParts(
			async (_path, options, visit) => {
				for (const row of odsTableRows(worksheet, options)) visit(row);
			},
		);

		const values = (key: string) =>
			Object.fromEntries(
				datasets
					.find((part) => part.key === key)!
					.records.find((record) => record.code === "E06000001")!
					.values.map((value) => [value.measure, value.value]),
			);

		expect(values("2022")["children-in-relative-low-income"]).toBe(4538);
		expect(
			values("2025")["children-in-relative-low-income-rate"],
		).toBeCloseTo(27.1839948);
	});
});
