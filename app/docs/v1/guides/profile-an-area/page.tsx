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

const HREF = "/docs/v1/guides/profile-an-area";

export const metadata = docsMetadata(
	"Profile your own area",
	"A step-by-step guide to adding up official statistics for an area you define with the UK Data Atlas API: a circle around a shop, a catchment you draw, a list of postcodes or a set of area codes.",
	HREF,
);

const API = API_BASE_URL;
const PROFILE = `${API}/areas:profile?geography=lsoa&codeYear=2021`;
const MEASURES = '"measures":["population","usual-residents-16-plus"]';
const CIRCLE = '"circle":{"center":[-1.5491,53.8008],"radiusM":1000}';

const json = (example: string) => ({
	contentType: "application/json",
	example,
});

export default function ProfileAreaGuidePage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Guide"
			title="Profile your own area"
			lede="Shops, clinics and delivery rounds don't follow council boundaries. Describe an area your own way, as a circle, a shape, postcodes or codes, and get official figures added up for it in one request."
			toc={[
				{ id: "draw", title: "Draw a circle" },
				{ id: "fit", title: "Check the fit" },
				{ id: "other-ways", title: "Describe it another way" },
				{ id: "compare", title: "Compare it" },
				{ id: "gaps", title: "Handle what can't be added up" },
			]}
		>
			<Steps>
				<Step id="draw" title="Draw a circle">
					<P>
						Say you're opening a shop in the middle of Leeds and
						want to know who lives within a kilometre. Send the
						point, as longitude then latitude, a radius in metres
						and the measures you want:
					</P>
					<Request
						url={PROFILE}
						body={json(`{${CIRCLE},${MEASURES}}`)}
						operationId="profileCustomArea"
					/>
					<P>
						The figures are built from small neighbourhoods called
						LSOAs, each home to about 1,500 people. `geography` and
						`codeYear` say so. They cover England and Wales, so in
						Scotland or Northern Ireland name a geography that is
						published there, such as `localAuthority`.
					</P>
				</Step>

				<Step id="fit" title="Check the fit">
					<P>
						A neighbourhood counts if its label point, a point
						inside it, falls in your circle. It then counts whole.
						Nothing is split, so every figure is a sum of published
						numbers, but the edge is only as neat as the
						neighbourhoods are.
					</P>
					<P>
						`area.shape` tells you how close it came: `shapeAreaKm2`
						is your circle and `selectedAreaKm2` is what was
						counted. `area.codes` lists the neighbourhoods, so you
						can [draw them](/docs/v1/guides/map).
					</P>
					<Callout tone="tip">
						A small circle fits badly, and one that catches no label
						point is refused with `no_areas_selected`. Make it
						bigger if the two areas are far apart.
					</Callout>
				</Step>

				<Step id="other-ways" title="Describe it another way">
					<P>Swap `circle` for whichever suits what you have:</P>
					<Table
						head={["Send", "When", "What it holds"]}
						rows={[
							[
								"`circle`",
								"You have a point",
								"`center` and `radiusM`, up to 20,000",
							],
							[
								"`polygon`",
								"You drew a catchment",
								"A GeoJSON polygon",
							],
							[
								"`postcodes`",
								"You have a customer list",
								"Up to 100 postcodes",
							],
							[
								"`codes`",
								"You know the areas",
								"Up to 500 codes of one geography and year",
							],
						]}
					/>
					<Request
						url={PROFILE}
						body={json(
							`{"postcodes":["LS1 4AP","LS2 9JT"],${MEASURES}}`,
						)}
					/>
					<P>
						Each postcode stands for the neighbourhood it's in, and
						two in the same one count it once. If a postcode can't
						be placed, the whole request is refused and `rejected`
						says which.
					</P>
				</Step>

				<Step id="compare" title="Compare it">
					<P>
						Add `compareTo` to set each figure beside another
						place's, for the same period:
					</P>
					<Request
						url={PROFILE}
						body={json(
							`{${CIRCLE},${MEASURES},"compareTo":"Leeds"}`,
						)}
					/>
					<P>
						Each result gains a `comparison` with the place's value
						and a `ratio`. For a count in an area inside the place,
						`ratio` is its share of the total: about 2.6% of people
						in Leeds live in this circle.
					</P>
				</Step>

				<Step id="gaps" title="Handle what can't be added up">
					<P>
						Counts add up. Medians, ranks and deciles don't, so a
						measure like `imd-decile` comes back `refused` with a
						reason while the others are still answered. Check each
						result's `status`, and leave a gap rather than showing
						zero.
					</P>
					<Table
						head={["Code", "What it means"]}
						rows={[
							[
								"`aggregation_not_supported`",
								"The measure can't be combined over areas",
							],
							[
								"`no_matching_source`",
								"It isn't published for this geography",
							],
							[
								"`partial_coverage`",
								"Some areas have no value. `codesWithoutValue` names them",
							],
							[
								"`ambiguous_dimension`",
								"It only comes in parts, with no total",
							],
						]}
					/>
					<Callout tone="note">
						{
							"A profile reads a measure's total, not one of its [breakdowns](/docs/v1/concepts/breakdowns). For a part, get its table from `/data/{measure}` and add up the rows for your `area.codes`."
						}
					</Callout>
					<P>
						A profile counts as 10 requests towards your [rate
						limit](/docs/v1/rate-limits), however many measures you
						send. The most is 25, so ask for them together.
					</P>
				</Step>
			</Steps>

			<EndpointRef id="profileCustomArea" />
			<EndpointRef id="findNearestAreas" />
			<EndpointRef id="convertSuppliedCounts" />
		</DocPage>
	);
}
