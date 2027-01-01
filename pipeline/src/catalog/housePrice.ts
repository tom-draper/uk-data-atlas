import type {
	Measure,
	MeasureObservationArtifact,
} from "@uk-data-atlas/catalogue/node";
import type { CatalogueRows } from "./rows.ts";
import { sha256 } from "./values.ts";
import type { CatalogManifest, CompiledMeasure } from "./manifest.ts";
import { countriesFor } from "@uk-data-atlas/catalogue/node";
import { measureSeriesKey } from "@uk-data-atlas/measures";

/**
 * The last period published for a full calendar year. The workbook is a
 * quarterly rolling series, and each year's figure here is the year ending
 * December; the final edition stops at the year ending March 2023, which is
 * not comparable and so is not published as a period.
 */
const LAST_DECEMBER_PERIOD = 2022;

/**
 * The house price partition, as the API serves it: every value under the code
 * its publisher used, except two wards moved onto their December 2020 codes, which
 * the selector names the published codes of.
 */
const housePricePeriods = (
	rows: CatalogueRows,
	measure: string,
): MeasureObservationArtifact["periods"] => {
	const source = {
		series: { measure },
		datasetId: "house-price",
		geography: "ward",
		boundaryYear: 2020,
	} as const;
	const periods = rows
		.periods(
			source,
			rows
				.heldPeriods(rows.selector(source))
				.filter((period) => Number(period) <= LAST_DECEMBER_PERIOD),
		)
		.filter(({ records }) => records.length > 0);
	if (periods.length === 0) throw new Error(`${measure} has no values`);
	return periods;
};

/** What sets one house price measure apart from another. */
const STATISTICS: Record<
	"median" | "mean" | "sales",
	Pick<Measure, "label" | "valueKind" | "unit" | "aggregation"> & {
		note: string;
	}
> = {
	median: {
		label: "Median house price paid",
		valueKind: "currency",
		unit: "GBP",
		aggregation: {
			kind: "non-aggregatable",
			statistic: "median",
			note: "A median of ward medians is not the median of the underlying sales, and no weight recovers it. Combining areas needs the sales themselves, which this source does not publish.",
			available: false,
		},
		note: "Medians of an even number of sales fall on a half penny in the workbook; values are rounded to the whole pound the publisher displays.",
	},
	mean: {
		label: "Mean house price paid",
		valueKind: "currency",
		unit: "GBP",
		aggregation: {
			kind: "intensive",
			operation: "weighted-mean",
			weight: {
				description:
					"Residential property sales in the same ward and year, published as house-price-sales.",
				datasetField: "sales",
			},
			available: false,
		},
		note: "Mean prices are rounded to the nearest pound.",
	},
	sales: {
		label: "Residential property sales",
		valueKind: "count",
		unit: "sales",
		aggregation: { kind: "extensive", operation: "sum", available: true },
		note: "The sales each median and mean price is taken over. A ward with no sales in a year has a count of zero and no price.",
	},
};

/**
 * Ward house prices, and the sales they are taken over, served under the codes
 * they were published against.
 */
export const compileHousePrice = (
	{ manifestPath, datasets }: CatalogManifest,
	rows: CatalogueRows,
	statistic: keyof typeof STATISTICS,
): CompiledMeasure => {
	const id = `house-price-${statistic}`;
	const { note, ...described } = STATISTICS[statistic];
	const seriesKey = measureSeriesKey({ measure: id });
	const housePrice = datasets.find((dataset) => dataset.id === "house-price");
	if (!housePrice)
		throw new Error(`${manifestPath} has no house-price dataset`);
	const housePriceByPeriod = housePricePeriods(rows, id);
	const housePriceContent = JSON.stringify({
		schemaVersion: 1,
		measureId: seriesKey,
		sourceGeography: { type: "ward", boundaryYear: 2020 },
		periods: housePriceByPeriod,
	});
	const housePriceMeasure: Measure = {
		id,
		...described,
		sources: [
			{
				datasetId: "house-price",
				periods: housePriceByPeriod.map((period) => period.period),
				sourceGeography: { type: "ward", boundaryYear: 2020 },
				coverage: {
					kind: "partial",
					countries: countriesFor(
						housePriceByPeriod.at(-1)?.records ?? [],
					),
					recordCount: housePriceByPeriod.at(-1)?.records.length ?? 0,
					note:
						statistic === "sales"
							? "Published for England and Wales only."
							: "Published for England and Wales only. A ward with too few sales in a period has no value for it, so the record count varies by period; the count here is the latest period's.",
				},
			},
		],
		availability: {
			sourceExact: true,
			conversion: false,
			aggregation: described.aggregation.available,
		},
		links: { data: `/v1/data/${id}` },
		notes: [
			"Each period is the year ending December of that year. The source is a quarterly rolling series whose last edition ends at March 2023; that partial year is not comparable and is not published here.",
			"The publisher's ward codes are mostly December 2020 codes. Two Leeds wards carry later codes, Temple Newsam and Garforth & Swillington. Each is served under its December 2020 code, whose boundary matches by at least 99.9%, with the source code retained as sourceAreaCode.",
			note,
		],
	};
	return {
		measure: housePriceMeasure,
		artifact: {
			schemaVersion: 1,
			contentHash: sha256(housePriceContent),
			measureId: seriesKey,
			sourceGeography: { type: "ward", boundaryYear: 2020 },
			periods: housePriceByPeriod,
		},
	};
};
