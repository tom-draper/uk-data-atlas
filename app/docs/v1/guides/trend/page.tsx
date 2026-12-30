import { Callout, DocPage, P, Step, Steps } from "@/components/docs/Content";
import { Request } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

export const metadata = docsMetadata(
	"Chart a trend",
	"A step-by-step guide to charting change over time with the UK Data Atlas API: read a measure, fetch a time series, rank change and quote the caveats.",
	"/docs/v1/guides/trend",
);

const API = API_BASE_URL;

export default function TrendGuidePage() {
	return (
		<DocPage
			href="/docs/v1/guides/trend"
			eyebrow="Guide"
			title="Chart a trend"
			lede="How has Birmingham's population changed, and how does that compare with everywhere else? This guide builds a trend you can stand behind, including the moments the API stops you making a mistake."
			toc={[
				{ id: "measure", title: "Read the measure" },
				{ id: "series", title: "Get the series" },
				{ id: "rank", title: "Put it in context" },
				{ id: "refusal", title: "Know what not to do" },
				{ id: "caveats", title: "Quote the caveats" },
			]}
		>
			<Steps>
				<Step id="measure" title="Read the measure">
					<P>
						Start by reading what the measure says about itself: its
						unit, whether it adds up, and which periods each of its
						sources covers. Here we'll use the local authority
						source on 2023 codes.
					</P>
					<Request
						url={`${API}/measures/population`}
						operationId="getMeasure"
					/>
				</Step>

				<Step id="series" title="Get the series">
					<P>
						Fetch every period for one area, oldest first, ready to
						plot. Each point in `data.series` has a `period` and a
						`value`.
					</P>
					<Request
						url={`${API}/data/population/series?place=E08000025&geography=localAuthority&codeYear=2023`}
						operationId="getSourceExactMeasureSeries"
					/>
				</Step>

				<Step id="rank" title="Put it in context">
					<P>
						A number on its own doesn't say much. Ask how
						Birmingham's growth from 2011 to 2022 ranks against
						every other local authority. The record gives its
						`relativeChange` and `rank`, and `coverage.areasRanked`
						says how many areas it was ranked against.
					</P>
					<Request
						url={`${API}/data/population/change?geography=localAuthority&codeYear=2023&startPeriod=2011&endPeriod=2022&by=relative&place=E08000025`}
						operationId="getSourceExactMeasureChange"
					/>
				</Step>

				<Step id="refusal" title="Know what not to do">
					<P>
						Some questions don't have a meaningful answer. A median
						house price can't be averaged across areas, so this is
						refused with `aggregation_not_supported` and an
						explanation:
					</P>
					<Request
						url={`${API}/data/house-price-median/value?period=2022&geography=ward&codeYear=2020&place=E92000001`}
						refusal="aggregation_not_supported"
						operationId="getMeasureValueForPlace"
					/>
					<Callout tone="note">
						Change is always measured within one set of area codes,
						so an area means the same place at the start and the
						end. Mixing in a boundary `release` is refused for the
						same reason. To follow a council that merged or changed
						code, see [Compare years across boundary
						changes](/docs/v1/guides/boundary-changes).
					</Callout>
				</Step>

				<Step id="caveats" title="Quote the caveats">
					<P>
						Finally, fetch the measure's quality report. Each source
						has a coverage note, such as which nations are included,
						to show beside your chart.
					</P>
					<Request
						url={`${API}/documents/measure-population.json`}
						operationId="getEvidenceDocument"
					/>
				</Step>
			</Steps>
		</DocPage>
	);
}
