import CodePanel from "@/components/docs/CodePanel";
import {
	Callout,
	DocPage,
	EndpointRef,
	List,
	P,
	Step,
	Steps,
	Table,
} from "@/components/docs/Content";
import { Request } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

const HREF = "/docs/v1/guides/rates";

export const metadata = docsMetadata(
	"Turn your counts into rates",
	"Turn your own counts into fair rates per 1,000 people with official UK population figures: choose the right population and year, match the areas, and rank the result.",
	HREF,
);

const API = API_BASE_URL;
const COUNCILS = `${API}/data/population?period=2024&geography=localAuthority&codeYear=2023&release=2023-05-uk-bgc-v2&include=area&limit=500&format=csv`;

export default function RatesGuidePage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Guide"
			title="Turn your counts into rates"
			lede="You had 340 referrals from Leeds and 290 from Bradford. Leeds sent more, but far more people live there. Divide each count by its population and the order can flip. This guide shows which population to use and how to do the sum."
			toc={[
				{ id: "population", title: "Choose the population" },
				{ id: "fetch", title: "Fetch it" },
				{ id: "divide", title: "Work out the rate" },
				{ id: "all", title: "Do every area at once" },
				{ id: "check", title: "Check before you publish" },
			]}
		>
			<Steps>
				<Step id="population" title="Choose the population">
					<P>
						Divide by the people who could have been counted. For a
						service open to everyone, that's the whole population.
						For one open to adults or households, use those instead:
					</P>
					<Table
						head={["Your count is of", "Divide by"]}
						rows={[
							["People of any age", "`population`"],
							[
								"People aged 16 and over",
								"`usual-residents-16-plus`, from the 2021 census",
							],
							[
								"Households",
								"`households` with `cars-or-vans=total`, from the 2021 census",
							],
						]}
					/>
					<P>
						Then choose the year closest to your count. For
						referrals made in 2024, use the 2024 population. If
						there isn't one for your year yet, use the latest and
						say so.
					</P>
				</Step>

				<Step id="fetch" title="Fetch it">
					<P>For one area, ask by name:</P>
					<Request
						url={`${API}/data/population/value?place=Leeds&period=2024`}
					/>
					<CodePanel
						title="Part of the response"
						language="json"
						code={`{
  "answer": { "period": "2024", "value": 845189, "unit": "people" },
  "place": { "name": "Leeds", "geography": "localAuthority", "code": "E08000035" }
}`}
					/>
					<P>
						Check `place` in the answer. A name can mean more than
						one area, and `Leeds` here is the council, not the
						city's built-up area. If your count covers something
						else, such as a ward, ask for that area.
					</P>
				</Step>

				<Step id="divide" title="Work out the rate">
					<P>
						Divide the count by the population and multiply by
						1,000:
					</P>
					<Table
						head={[
							"Council",
							"Referrals",
							"Population, 2024",
							"Per 1,000 people",
						]}
						rows={[
							["Leeds", "340", "845,189", "0.40"],
							["Bradford", "290", "563,605", "0.51"],
						]}
					/>
					<P>
						Leeds sent more referrals, but a person in Bradford was
						more likely to be referred. If your rates come out as
						tiny decimals, use 10,000 or 100,000 instead, and use
						the same one for every area.
					</P>
				</Step>

				<Step id="all" title="Do every area at once">
					<P>
						For more than a few areas, load every council's
						population and match it to your counts by code:
					</P>
					<CodePanel
						title="Python"
						language="python"
						code={`import pandas as pd

counts = pd.DataFrame({
    "areaCode": ["E08000035", "E08000032"],
    "referrals": [340, 290],
})
people = pd.read_csv("${COUNCILS}")

rates = counts.merge(people, on="areaCode", how="left", validate="one_to_one")
rates["per_1000"] = (rates["referrals"] / rates["value"] * 1000).round(2)

print(rates.sort_values("per_1000", ascending=False)[["areaName", "per_1000"]])
#    areaName  per_1000
# 1  Bradford      0.51
# 0     Leeds      0.40`}
					/>
					<P>
						In a spreadsheet, load the populations into a sheet
						called `Population`, as in [Get figures into a
						spreadsheet](/docs/v1/guides/spreadsheets#sheets). With
						your codes in column A and your counts in column B, the
						rate is:
					</P>
					<CodePanel
						title="Google Sheets or Excel"
						code="=B2 / XLOOKUP(A2, Population!A:A, Population!C:C) * 1000"
					/>
					<P>
						That expects the code in column A and the value in
						column C. If you kept every column in Excel, they're `K`
						and `O`.
					</P>
					<Callout tone="tip">
						Only have names, or codes from another year? [Identify a
						column of codes](/docs/v1/guides/identify-codes) first.
						A row with no match gives an empty rate, not a zero.
					</Callout>
				</Step>

				<Step id="check" title="Check before you publish">
					<List
						items={[
							"**The areas match.** Counts by ward need ward populations. To use council populations, [convert your counts](/docs/v1/guides/convert-counts) to councils first.",
							"**It isn't a rate already.** `claimant-rate` and `unemployment-rate` have been divided for you. Look at the measure's `unit`: if it starts with `%`, leave it alone.",
							"**Small places jump around.** About 2,400 people live on the Isles of Scilly, so one more referral adds 0.4 to its rate. Show the count beside the rate.",
							"**Never average rates.** For Leeds and Bradford together, add the counts and the populations, then divide: 630 out of 1,408,794 is 0.45.",
						]}
					/>
					<P>
						Say what you divided by, such as “per 1,000 people,
						using mid-2024 population estimates”. [Get
						attribution](/docs/v1/reference/governance/attribution)
						gives you the credit line for the population figures.
					</P>
				</Step>
			</Steps>

			<EndpointRef id="getMeasureValueForPlace" />
			<EndpointRef id="getMeasureObservations" />
		</DocPage>
	);
}
