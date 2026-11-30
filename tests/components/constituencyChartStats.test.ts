import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BrexitHanrettyEstimatesChart, {
	resolveBrexitHanrettyStats,
} from "@/components/datasets/politics/referendums/brexit-constituency/BrexitHanrettyEstimatesChart";
import type { BrexitConstituencyDataset, SelectedArea } from "@/lib/types";

const ward: SelectedArea = {
	type: "ward",
	code: "W1",
	name: "Example ward",
	data: null,
};

const codeMapper = { getConstituencyForWard: () => "C1" };

const dataset: BrexitConstituencyDataset = {
	id: "brexit-constituency-2016",
	type: "brexit-constituency",
	year: 2016,
	boundaryType: "constituency",
	boundaryYear: 2024,
	data: {
		C1: {
			constituencyCode: "C1",
			constituencyName: "Example constituency",
			pctLeave: 55,
			isKnownResult: true,
		},
	},
	results: { C1: "leave" },
};

describe("constituency chart stats", () => {
	it("shows Hanretty estimates for a ward's best-fit constituency", () => {
		expect(
			resolveBrexitHanrettyStats(dataset, null, ward, codeMapper),
		).toEqual({ pctLeave: 55, pctRemain: 45 });
	});

	it("shows the empty state when no constituency in the map scope has estimates", () => {
		const markup = renderToStaticMarkup(
			createElement(BrexitHanrettyEstimatesChart, {
				year: 2016,
				activeDataset: dataset,
				availableDatasets: { 2016: dataset },
				aggregatedData: {
					2016: {
						totalLeave: 0,
						totalRemain: 0,
						totalVotes: 0,
						electorate: 0,
						pctLeave: 0,
						pctRemain: 0,
					},
				},
				selectedArea: null,
				activeViz: {
					datasetId: dataset.id,
					datasetType: dataset.type,
					datasetYear: dataset.year,
				},
				setActiveViz: () => {},
			}),
		);

		expect(markup).toContain("No data available");
	});
});
