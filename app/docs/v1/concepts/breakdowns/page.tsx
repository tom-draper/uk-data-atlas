import {
	Callout,
	DocPage,
	EndpointRef,
	H2,
	P,
	Table,
} from "@/components/docs/Content";
import { Request } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

const HREF = "/docs/v1/concepts/breakdowns";

export const metadata = docsMetadata(
	"Breakdowns",
	"How to ask the UK Data Atlas API for part of a measure, such as burglary within recorded crime or votes for one party, and what to do when a request needs you to choose.",
	HREF,
);

const CRIMES = `${API_BASE_URL}/data/recorded-crimes`;

export default function BreakdownsPage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Concepts"
			title="Breakdowns"
			lede="Some measures come in parts. Recorded crime splits by offence, votes by party and pay by where people live or work. You pick the part you want with one extra parameter."
			toc={[
				{ id: "dimensions", title: "Dimensions and members" },
				{ id: "one", title: "Ask for one part" },
				{ id: "several", title: "Ask for several" },
				{ id: "choose", title: "When you have to choose" },
				{ id: "crossed", title: "Combining dimensions" },
				{ id: "endpoints", title: "Useful endpoints" },
			]}
		>
			<H2 id="dimensions">Dimensions and members</H2>
			<P>
				A way of splitting a measure is a **dimension**, and each part
				is a **member**. `recorded-crimes` has one dimension, `offence`,
				with members like `burglary` and `robbery`. A measure lists its
				own under `dimensions`:
			</P>
			<Request url={`${API_BASE_URL}/measures/recorded-crimes`} />
			<P>
				You can also search for a part by name. `/measures?q=burglary`
				finds `recorded-crimes`, so you don't need to know which measure
				it belongs to.
			</P>
			<Callout tone="warning">
				Members can sit inside each other. Burglary is part of theft,
				and its `parent` says so. Add the two together and you count
				burglaries twice.
			</Callout>

			<H2 id="one">Ask for one part</H2>
			<P>
				Use the dimension as a query parameter and the member as its
				value. This is burglary in Leeds:
			</P>
			<Request url={`${CRIMES}/value?place=Leeds&offence=burglary`} />
			<P>
				Leave the parameter out and you get the total, where the
				publisher gives one. The response says so in `defaults`, here
				`offence: total`.
			</P>

			<H2 id="several">Ask for several</H2>
			<P>
				Separate members with commas, or use `*` for all of them. The
				answer is a `breakdown` list with one entry for each member:
			</P>
			<Request
				url={`${CRIMES}/value?place=Leeds&offence=burglary,robbery`}
			/>
			<P>
				This works for a value and for a series. Tables, rankings,
				changes and comparisons read one member at a time, so send one
				request for each.
			</P>

			<H2 id="choose">When you have to choose</H2>
			<P>
				Not every measure has a total. There's no overall broadband
				availability, only availability at each speed. Asking one place
				for a value gives you every part. Asking for a ranking is
				refused with `ambiguous_dimension`, because the API won't pick a
				speed for you:
			</P>
			<Request
				url={`${API_BASE_URL}/data/broadband-availability/rankings?period=2025`}
				refusal="ambiguous_dimension"
			/>
			<P>
				Each entry in `choices` has an `href` with the parameter filled
				in, so you can follow the one you meant. These are the ones
				people ask for most:
			</P>
			<Table
				head={["Measure", "Say which", "For example"]}
				rows={[
					[
						"`broadband-availability`",
						"The speed",
						"`broadband-speed=gigabit`",
					],
					[
						"`gross-annual-pay`",
						"Where people live or work, and median or mean",
						"`earnings-place=residence&pay-statistic=median`",
					],
					["`life-expectancy`", "The sex", "`sex=female`"],
					[
						"`party-votes`, `party-vote-share`",
						"The party",
						"`party=lab`",
					],
				]}
			/>

			<H2 id="crossed">Combining dimensions</H2>
			<P>
				Two dimensions only combine if the publisher counted them
				together. `gross-annual-pay` is published for every mix of place
				and statistic, so you can name both. The census counts
				households by tenure and by car ownership in separate tables, so
				nobody has published how many social renters have no car:
			</P>
			<Request
				url={`${API_BASE_URL}/data/households/value?place=Leeds&tenure=social-rented&cars-or-vans=none`}
				refusal="no_matching_series"
			/>
			<P>
				`choices` lists what is published. Pick one, or drop a
				parameter.
			</P>
			<P>
				A misspelt member is refused with `unknown_dimension_member` and
				the full list in `members`. See [Errors](/docs/v1/errors).
			</P>

			<H2 id="endpoints">Useful endpoints</H2>
			<EndpointRef id="getMeasure" />
			<EndpointRef id="getMeasureValueForPlace" />
			<EndpointRef id="getSourceExactMeasureSeries" />
		</DocPage>
	);
}
