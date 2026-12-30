import CodePanel from "@/components/docs/CodePanel";
import {
	Callout,
	DocPage,
	EndpointRef,
	P,
	Step,
	Steps,
	Table,
} from "@/components/docs/Content";
import { Request } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

const HREF = "/docs/v1/guides/boundary-changes";

export const metadata = docsMetadata(
	"Compare years when boundaries have changed",
	"Compare UK statistics across council mergers and new area codes: see what changed, find what replaced an area, and put old figures on today's boundaries.",
	HREF,
);

const API = API_BASE_URL;
const MERGERS =
	"local-authority-2022-12-uk-bgc-v2-to-2023-05-uk-bgc-v2-official-lookup";
const TODAY = "on=localAuthority/2026-05-uk-bgc";

export default function BoundaryChangesGuidePage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Guide"
			title="Compare years when boundaries have changed"
			lede="In April 2023 Allerdale, Carlisle and Copeland became one council, Cumberland. In 2025 a housing development moved from Barnsley to Sheffield, and both councils got new codes. Match two years by code and all five old councils seem to vanish. This guide puts every year on the same areas."
			toc={[
				{ id: "what", title: "See what changed" },
				{ id: "follow", title: "Follow one area" },
				{ id: "today", title: "Read figures on today's areas" },
				{ id: "own", title: "Move your own counts" },
				{ id: "back", title: "Keep an area that's gone" },
				{ id: "gaps", title: "Handle the gaps" },
			]}
		>
			<Steps>
				<Step id="what" title="See what changed">
					<P>
						Compare the two sets of boundaries your years are on.
						Between December 2022 and May 2023, the UK went from 374
						councils to 361:
					</P>
					<Request
						url={`${API}/boundary-releases:compare?geography=localAuthority&from=2022-12-uk-bgc-v2&to=2023-05-uk-bgc-v2`}
					/>
					<P>
						`codes.onlyInFrom` lists the 17 codes that stopped being
						used, and `codes.onlyInTo` the 4 new ones. If both lists
						are empty, you can match your years by code.
					</P>
					<Callout tone="note">
						The same code in both years doesn't prove the boundary
						stayed the same. `continuity` says whether anyone has
						checked.
					</Callout>
				</Step>

				<Step id="follow" title="Follow one area">
					<P>
						Ask for an old area's history to see what replaced it.
						Allerdale's `successor` is Cumberland:
					</P>
					<Request
						url={`${API}/areas/localAuthority/2022-12-uk-bgc-v2/E07000026/history`}
					/>
					<CodePanel
						title="Part of the response"
						language="json"
						code={`{
  "relation": "successor",
  "counterpart": {
    "id": "localAuthority/2023-05-uk-bgc-v2/E06000063",
    "code": "E06000063",
    "labels": ["Cumberland"]
  }
}`}
					/>
				</Step>

				<Step id="today" title="Read figures on today's areas">
					<P>
						You often don't need to convert anything. Add `on` to a
						time series and every year comes back on the boundaries
						you name. The population figures use Sheffield's old
						code, but you can ask with the new one:
					</P>
					<Request
						url={`${API}/data/population/series?place=E08000039&${TODAY}&datasetId=population-uk`}
					/>
					<CodePanel
						title="Part of the response"
						language="json"
						code={`"series": [
  { "period": "2023", "value": 575586, "method": "exact" },
  { "period": "2024", "value": 582493, "method": "exact" }
]`}
					/>
					<P>
						Each value has a `method`, so you know what you're
						quoting:
					</P>
					<Table
						head={["Method", "What it means"]}
						rows={[
							["`native`", "The publisher's own figure."],
							[
								"`exact`",
								"Whole areas added together, or matched one to one by an official lookup. Nothing is split.",
							],
							[
								"`weighted`",
								"An old area was split between new ones, so this is an estimate.",
							],
						]}
					/>
					<P>
						Sheffield's values are `exact` because the official
						lookup matches its old code to its new one. The figures
						from before 2025 still describe the slightly smaller
						city, so mention it if a small change would matter.
					</P>
					<P>
						For every council at once, ask for one period on the
						same boundaries:
					</P>
					<Request
						url={`${API}/data/population/releases?${TODAY}&period=2024&datasetId=population-uk`}
					/>
				</Step>

				<Step id="own" title="Move your own counts">
					<P>
						Your own figures can make the same move. Send your 2022
						counts to the lookup between the two sets of boundaries:
					</P>
					<Request
						url={`${API}/crosswalks/${MERGERS}:convert?semantics=count`}
						body={{
							contentType: "application/json",
							example: JSON.stringify({
								rows: [
									{ name: "Allerdale", value: 40 },
									{ name: "Carlisle", value: 25 },
									{ name: "Copeland", value: 10 },
									{ name: "Leeds", value: 300 },
								],
							}),
						}}
					/>
					<P>
						The three Cumbrian councils become 75 for Cumberland,
						Leeds stays at 300, and you can now compare them with
						your 2023 counts. [Convert your own
						counts](/docs/v1/guides/convert-counts) covers wards,
						constituencies and areas that split.
					</P>
				</Step>

				<Step id="back" title="Keep an area that's gone">
					<P>
						Sometimes the old area is the one you care about. Where
						figures exist for small enough areas, they can be added
						back up to it. This is Allerdale's population to 2024, a
						year after the council was abolished:
					</P>
					<Request
						url={`${API}/data/population/series?place=E07000026&on=localAuthority/2022-12-uk-bgc-v2&datasetId=population-lsoa`}
					/>
				</Step>

				<Step id="gaps" title="Handle the gaps">
					<P>
						Counts add up, but medians don't. There's no way to get
						Cumberland's median pay from the medians of three
						councils, so its series starts in 2022, and `gaps` lists
						the earlier years with the reason, `not-combinable`:
					</P>
					<Request
						url={`${API}/data/gross-annual-pay/series?place=E06000063&${TODAY}&earnings-place=residence&pay-statistic=median`}
					/>
					<P>
						Show those years as missing, not as zero. Sheffield's
						pay runs all the way from 2012, because one council
						replaced one council.
					</P>
					<Callout tone="warning">
						Some measures can't be moved at all and are refused with
						`operation_not_supported`. The `detail` says why.
					</Callout>
				</Step>
			</Steps>

			<EndpointRef id="compareBoundaryReleases" />
			<EndpointRef id="getAreaHistory" />
			<EndpointRef id="getSourceExactMeasureSeries" />
			<EndpointRef id="convertSuppliedCounts" />
		</DocPage>
	);
}
