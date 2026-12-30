import Link from "next/link";
import { Callout, DocPage, H2, List, Table } from "@/components/docs/Content";
import { EndpointPath } from "@/components/docs/Endpoint";
import { docsMetadata } from "@/lib/docs/metadata";
import { endpointContent } from "@/lib/docs/navigation";
import {
	findOperationById,
	loadApiContract,
	operationHref,
} from "@/lib/docs/openapi";

const HREF = "/docs/v1/which-endpoint";

export const metadata = docsMetadata(
	"Which endpoint do I need?",
	"Find the right UK Data Atlas API endpoint for the job, from one figure for one place to a whole dataset, a map or your own data.",
	HREF,
);

/** What someone wants, and the endpoint that does it. */
type Need = [want: string, operationId: string];

const FIGURES: Need[] = [
	["One figure for one place", "getMeasureValueForPlace"],
	["One place over time", "getSourceExactMeasureSeries"],
	["Every area for one period", "getMeasureObservations"],
	["The highest or lowest areas", "getSourceExactMeasureRankings"],
	["Where a figure changed most", "getSourceExactMeasureChange"],
	["Two areas side by side", "compareSourceExactMeasureAreas"],
	["Areas like this one", "findSimilarAreas"],
	["Everything, as one file", "downloadMeasure"],
];

const PLACES: Need[] = [
	["What a name could mean", "resolvePlaces"],
	["The areas a postcode is in", "resolvePostcode"],
	["The areas a point is in", "findContainingAreas"],
	["The wards in a council", "getAreaChildren"],
	["What an area is part of", "getAreaParents"],
	["What replaced an area", "getAreaHistory"],
	["The councils in Greater Manchester", "getNamedLocationMembers"],
];

const MAPS: Need[] = [
	["One area's outline", "getAreaGeometry"],
	["The outlines inside an area", "getAreaChildrenGeometry"],
	["Tiles for a web map", "getMapResource"],
	["Values to colour those tiles", "getMapResourceJoin"],
	["Boundaries for QGIS or DuckDB", "getMapResourceFeatures"],
];

const YOUR_DATA: Need[] = [
	["Which areas my codes or names are", "validateAreaValuesPosted"],
	["The areas for my postcodes", "resolvePostcodes"],
	["The areas for my points", "findContainingAreasForPoints"],
	["My values, ready to map", "joinRowsToBoundaryRelease"],
	["My counts on other boundaries", "convertSuppliedCounts"],
	["Figures for an area I draw", "profileCustomArea"],
];

const CATALOGUE: Need[] = [
	["Which measures there are", "listMeasures"],
	["What a measure covers", "getMeasure"],
	["Which boundaries applied on a date", "resolveBoundaryReleaseForDate"],
	["How to credit the sources", "getAttribution"],
];

function Needs({ needs }: { needs: Need[] }) {
	const contract = loadApiContract();
	return (
		<Table
			head={["You want", "Use"]}
			rows={needs.map(([want, id]) => {
				const operation = findOperationById(contract, id);
				return [
					want,
					<Link
						key={id}
						href={operationHref(operation)}
						className="group block"
					>
						<span className="font-medium text-slate-900 group-hover:underline">
							{endpointContent(operation).title}
						</span>
						<EndpointPath
							path={operation.path}
							className="mt-0.5 block text-[12.5px] text-slate-500"
						/>
					</Link>,
				];
			})}
		/>
	);
}

export default function WhichEndpointPage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Get started"
			title="Which endpoint do I need?"
			lede="Start from what you want and follow the link. Most projects only need two or three of these."
			toc={[
				{ id: "figures", title: "Figures" },
				{ id: "places", title: "Places" },
				{ id: "maps", title: "Maps" },
				{ id: "your-data", title: "Your own data" },
				{ id: "catalogue", title: "What's available" },
				{ id: "close-calls", title: "Close calls" },
			]}
		>
			<Callout tone="tip">
				Not sure? Try [Get a value for a
				place](/docs/v1/reference/start-here/measure-value-for-place).
				It takes a name, a postcode or a code, and works out the rest.
			</Callout>

			<H2 id="figures">Figures</H2>
			<Needs needs={FIGURES} />

			<H2 id="places">Places</H2>
			<Needs needs={PLACES} />

			<H2 id="maps">Maps</H2>
			<Needs needs={MAPS} />

			<H2 id="your-data">Your own data</H2>
			<Needs needs={YOUR_DATA} />

			<H2 id="catalogue">What's available</H2>
			<Needs needs={CATALOGUE} />

			<H2 id="close-calls">Close calls</H2>
			<List
				items={[
					"**A value or observations?** Use `/value` when you know the place by name and want one answer. Use `/data/{measure}` when you want many areas at once and know which `geography` and `codeYear` you need.",
					"**Pages or a file?** Page through observations for a few hundred rows. For a whole measure, [download it](/docs/v1/formats) in one request.",
					"**Years on different boundaries?** Don't line the codes up yourself. [Read on today's boundaries](/docs/v1/reference/trend/measure-boundary-releases) puts every period on one set, and [a guide](/docs/v1/guides/boundary-changes) walks through it.",
					"**A postcode's areas or its figures?** `/postcodes/{postcode}` tells you which areas it's in. To go straight to a figure, pass the postcode as `place` to `/value`.",
				]}
			/>
		</DocPage>
	);
}
