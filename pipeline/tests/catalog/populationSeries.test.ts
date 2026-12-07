import { expect, test } from "vitest";
import { measureSeriesKey } from "@uk-data-atlas/measures";
import { compilePopulation } from "../../src/catalog/population.ts";
import { compilePopulationDensity } from "../../src/catalog/populationDensity.ts";
import type { CatalogManifest } from "../../src/catalog/manifest.ts";
import { sha256 } from "../../src/catalog/values.ts";
import { fixtureRows } from "./rowFixtures.ts";

test("population partitions and density use canonical series and matching hashes", () => {
	const rows = fixtureRows([
		{
			dataset: "population",
			measure: "population",
			geography: "ward",
			release: "2023-12-uk-bgc",
			periods: { "2022": { E05000001: 5 } },
		},
		{
			dataset: "population-uk",
			measure: "population",
			geography: "localAuthority",
			release: "2023-12-uk-bgc",
			periods: { "2022": { E06000001: 5 } },
		},
		{
			dataset: "population-constituency",
			measure: "population",
			geography: "constituency",
			release: "2024-07-uk-bgc",
			periods: { "2022": { E14001063: 5 } },
		},
		{
			dataset: "population-lsoa",
			measure: "population",
			geography: "lsoa",
			release: "2021-12-ew-bgc-v5",
			periods: { "2022": { E01000001: 5 } },
		},
		{
			dataset: "population-data-zone-scotland",
			measure: "population",
			geography: "dataZone",
			release: "2022-sc-bfc",
			periods: { "2022": { S01013482: 5 } },
		},
		{
			dataset: "population-data-zone-ni",
			measure: "population",
			geography: "dataZone",
			release: "2021-ni",
			periods: { "2022": { N20000001: 5 } },
		},
		{
			dataset: "population-council-scotland",
			measure: "population",
			geography: "localAuthority",
			release: "2023-12-uk-bgc",
			periods: { "2022": { S12000033: 5 } },
		},
		{
			dataset: "population-district-ni",
			measure: "population",
			geography: "localAuthority",
			release: "2023-12-uk-bgc",
			periods: { "2022": { N09000001: 5 } },
		},
		{
			dataset: "land-area",
			measure: "area",
			geography: "localAuthority",
			release: "2024-uk-bfc",
			members: { surface: "land" },
			// Hectares, which the density divides down to square kilometres.
			periods: { "2024": { E06000001: 200 } },
		},
	]);
	const manifest = {
		manifestPath: "manifest",
		datasets: [
			{
				id: "population",
				summary: { dataRecordCount: 1, boundaryYears: [2023] },
			},
			{
				id: "population-uk",
				summary: {
					dataRecordCount: 1,
					datasetCount: 1,
					boundaryYears: [2023],
				},
			},
			{
				id: "population-constituency",
				summary: { dataRecordCount: 1, boundaryYears: [2024] },
			},
			...[
				"population-lsoa",
				"population-data-zone-scotland",
				"population-data-zone-ni",
				"population-council-scotland",
				"population-district-ni",
			].map((id) => ({ id, summary: { dataRecordCount: 1 } })),
			{ id: "land-area", summary: { boundaryYears: [2024] } },
		],
	} as CatalogManifest;
	const result = compilePopulation(manifest, rows);
	const density = compilePopulationDensity(
		manifest,
		rows,
		result.localAuthorityObservations.periods,
	);
	rows.close();
	for (const artifact of [
		result.wardObservations,
		result.localAuthorityObservations,
		result.constituencyObservations,
		...result.nationalObservations.map(({ observations }) => observations),
		density.artifact,
	]) {
		const { contentHash, ...content } = artifact;
		expect(artifact.measureId).toBe(
			measureSeriesKey({
				measure:
					artifact === density.artifact
						? "population-density"
						: "population",
			}),
		);
		expect(contentHash).toBe(sha256(JSON.stringify(content)));
	}
	expect(density.artifact.periods[0]!.records[0]!.value).toBe(2.5);
});
