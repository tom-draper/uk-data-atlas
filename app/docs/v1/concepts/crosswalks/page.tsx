import {
	Callout,
	DocPage,
	EndpointRef,
	H2,
	List,
	P,
	Table,
} from "@/components/docs/Content";
import { Request, SpecExample } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

export const metadata = docsMetadata(
	"Crosswalks",
	"How the UK Data Atlas API maps one set of areas onto another: wards into councils, old constituencies into new ones, and overlapping areas.",
	"/docs/v1/concepts/crosswalks",
);

export default function CrosswalksPage() {
	return (
		<DocPage
			href="/docs/v1/concepts/crosswalks"
			eyebrow="Concepts"
			title="Crosswalks"
			lede="A crosswalk connects one set of areas to another: the wards inside a council, or the 2024 constituency that replaced a 2010 one. Whenever the API moves between geographies, it does it through a crosswalk you can see and name."
			toc={[
				{ id: "kinds", title: "Kinds of crosswalk" },
				{ id: "uses", title: "What they're used for" },
				{ id: "analysis", title: "Converting for analysis" },
				{ id: "translate", title: "Translating a code" },
				{
					id: "lookup-or-convert",
					title: "Which crosswalk for which job",
				},
				{ id: "missing", title: "When there's no crosswalk" },
				{ id: "endpoints", title: "Useful endpoints" },
			]}
		>
			<H2 id="kinds">Kinds of crosswalk</H2>
			<P>
				A crosswalk's `method` says how it was made. Some come straight
				from an official lookup:
			</P>
			<Table
				head={["Method", "What it says", "Example"]}
				rows={[
					[
						"`official-lookup`",
						"Which areas match or replaced which, as the publisher states it. Some carry no weights.",
						"2010 constituencies to 2024 constituencies",
					],
					[
						"`clean-containment`",
						"Each area sits wholly inside exactly one larger area.",
						"Wards within local authorities",
					],
				]}
			/>
			<P>
				Where there's no lookup, or it doesn't say how to share out a
				count, we work one out from the boundaries, postcodes and
				population:
			</P>
			<Table
				head={["Method", "What it says", "Example"]}
				rows={[
					[
						"`postcode-overlap`",
						"Every area that shares residents, weighted by how many.",
						"Wards to constituencies",
					],
					[
						"`population-overlap`",
						"How much areas overlap, weighted by the people living in each part.",
						"2010 constituencies to 2024 constituencies",
					],
					[
						"`area-overlap`",
						"How much areas overlap, weighted by land.",
						"Constituencies to local authorities",
					],
					[
						"`postcode-area-overlap`",
						"How a postcode district or sector splits across areas, by postcodes or by residents.",
						"Postcode districts to constituencies",
					],
					[
						"`best-fit`",
						"The one area that holds most of each area, where they don't nest.",
						"Wards to constituencies",
					],
					[
						"`geometric-containment`",
						"Which larger area each one sits inside, read from the boundaries.",
						"Senedd constituencies to electoral regions",
					],
					[
						"`extent-continuity`",
						"Which areas kept the same boundary from one release to the next.",
						"December 2025 wards to May 2026 wards",
					],
				]}
			/>
			<P>
				Every crosswalk is checked before it's published. Containment
				must give each area exactly one parent, and an area's weights
				must add up to 1. [Get a
				crosswalk](/docs/v1/reference/geography/crosswalk) shows the
				results with its method and quality.
			</P>

			<H2 id="uses">What they're used for</H2>
			<List
				items={[
					"Finding an area's [parents](/docs/v1/reference/geography/area-parents) and [children](/docs/v1/reference/geography/area-children).",
					"[Translating a code](/docs/v1/reference/geography/translate-area-code) from one geography or year to another.",
					"[Converting data](/docs/v1/reference/trend/convert-source-exact-measure) onto different areas, such as ward counts up to councils.",
					"Listing the areas inside a [named location](/docs/v1/concepts/places#named-locations).",
				]}
			/>
			<P>
				The API never picks a crosswalk for you when it matters. When
				you convert data, you name the crosswalk, and the response
				repeats how it was made.
			</P>

			<H2 id="analysis">Converting for analysis</H2>
			<P>
				A crosswalk existing doesn't make every conversion through it
				sound. Moving collisions counted on LSOAs up to councils works,
				because each LSOA sits inside one council and collisions add up;
				adding ward medians up into a council median doesn't. The Atlas
				keeps a list of the measure, source and boundary combinations it
				has reviewed as safe to convert:
			</P>
			<Request
				url={`${API_BASE_URL}/analysis-geographies?measure=road-collisions`}
			/>
			<P>
				Before fetching anything, ask for a plan. It names the source
				figures, the crosswalk and whether the period can be compared on
				the boundaries you want, and always offers the publisher's own
				figures as a safer alternative. It fetches and changes no data:
			</P>
			<Request
				url={`${API_BASE_URL}/analysis:plan?measure=road-collisions&period=2025&geography=lsoa&codeYear=2021&to=localAuthority/2023-05-uk-bgc-v2`}
			/>
			<P>
				A reviewed conversion can then be used with `analysisGeography`
				on [Get a time
				series](/docs/v1/reference/trend/source-exact-measure-series),
				or through [Convert to other
				areas](/docs/v1/reference/trend/convert-source-exact-measure). A
				combination that hasn't been reviewed is reported as
				`not-comparable`, never quietly substituted.
			</P>
			<P>
				Not sure which conversions exist? Ask what's published from one
				exact release. Add a `to` release and a `purpose` to compare the
				paths between them, with their coverage and what each may be
				used for:
			</P>
			<Request
				url={`${API_BASE_URL}/relationships?from=ward/2023-12-uk-bgc&to=localAuthority/2023-12-uk-bgc&purpose=membership`}
			/>

			<H2 id="translate">Translating a code</H2>
			<P>
				Here's a ward translated into the local authority it belongs to.
				`purpose=membership` asks for containment:
			</P>
			<SpecExample id="translateAreaCode" />

			<H2 id="lookup-or-convert">Which crosswalk for which job</H2>
			<P>
				A `best-fit` crosswalk is a lookup: it names the one parent
				holding most of each ward, so use it to ask which constituency a
				ward is in. It cannot convert counts, because a ward that
				straddles two constituencies is placed wholly in one. A
				`postcode-overlap` crosswalk is for conversion: it lists every
				constituency a ward has residents in and weights each by those
				residents, so use it, with `purpose=apportion`, to convert a
				count. Its weights sum to 1 for each ward, and pairs holding
				less than 1% of a ward&apos;s residents, households, dwellings
				and postcodes are left out.
			</P>

			<H2 id="missing">When there&apos;s no crosswalk</H2>
			<P>
				Crosswalks link exact releases, and publishers don&apos;t
				publish one for every pair. Parishes have no lookup to the 2024
				constituencies, for example. Ask before you convert:
			</P>
			<Request
				url={`${API_BASE_URL}/relationships?from=parish/2024-12-ew-bgc&to=constituency/2024-07-uk-bgc&purpose=apportion`}
			/>
			<P>
				`status` is `available`, `partial` or `unsupported`, and
				`reason` says why. When no single crosswalk links the two, the
				API looks for a route through several. Its `coverage` shows how
				much of the source gets through, while `operations` says whether
				it may only be used for weighted estimates.
			</P>
			<P>When the answer isn&apos;t good enough, you can:</P>
			<List
				items={[
					"Get the same data from its publisher on a release that has a lookup, such as May 2025 wards.",
					"Use the publisher's own figures for the target areas, where they exist.",
					"Accept a partial route as an estimate, and report its coverage alongside the results.",
				]}
			/>
			<Callout tone="note">
				[Converting your own
				counts](/docs/v1/reference/geography/convert-supplied-counts)
				goes through one named crosswalk between the exact releases, and
				a best-fit crosswalk can&apos;t convert counts. If a lookup you
				need is missing, [open an
				issue](https://github.com/tom-draper/uk-data-atlas/issues) and
				say which releases it should join.
			</Callout>

			<H2 id="endpoints">Useful endpoints</H2>
			<EndpointRef id="listCrosswalks" />
			<EndpointRef id="translateAreaCode" />
			<EndpointRef id="getAreaRelationships" />
			<EndpointRef id="queryRelationships" />
			<EndpointRef id="listAnalysisGeographies" />
			<EndpointRef id="planAnalysis" />
			<EndpointRef id="convertSuppliedCounts" />
		</DocPage>
	);
}
