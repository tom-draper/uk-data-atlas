import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/navigation/IntentLink";
import { H2, H3, P } from "@/components/docs/Content";
import PlaceSearch from "@/components/places/PlaceSearch";
import ReferencePage from "@/components/reference/ReferencePage";
import {
	geographyName,
	geographyNoun,
	namedKindName,
} from "@/lib/places/labels";
import {
	loadAreaProfiles,
	loadPlaceIndex,
	PLACE_REGIONS,
	placeRegions,
} from "@/lib/places/load";
import {
	compareDistricts,
	loadPostcodeDistricts,
} from "@/lib/places/postcodes";
import type {
	AreaProfile,
	NamedRef,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Places",
	description:
		"Look up any UK ward, parish, town, village, local authority, constituency, police force area, or named place by code or name: its map, its boundary history, the areas it sits within and the data published for it.",
	path: "/places",
});

const linkClass = "text-slate-700 link-underline";

const NAMED_KINDS = [
	"country",
	"region",
	"combined-authority",
	"county",
	"ceremonial-county",
	"historic-county",
	"editorial-grouping",
];

/** The areas listed by region, each region a section of its own. */
const AREA_SECTIONS = [
	{ geography: "localAuthority", prefix: "councils" },
	{ geography: "constituency", prefix: "constituencies" },
] as const;

/** The parts of a council with no parish have codes of their own. */
const isUnparished = (code: string) => code.startsWith("E43");

function PlaceList({ entries }: { entries: PlaceIndexEntry[] }) {
	return (
		<ul className="columns-2 gap-x-6 wrap-break-word text-[14px] sm:columns-3 *:break-inside-avoid *:py-0.5">
			{[...entries]
				.sort((a, b) => a[1].localeCompare(b[1]))
				.map(([id, name]) => (
					<li key={id}>
						<IntentLink
							href={`/places/${id}`}
							className={linkClass}
						>
							{name}
						</IntentLink>
					</li>
				))}
		</ul>
	);
}

function Count({ count }: { count: number }) {
	return (
		<span className="ml-2 text-[14px] font-normal text-slate-400">
			{count.toLocaleString("en-GB")}
		</span>
	);
}

/** Each council with a count, linked to the list of them on its own page. */
function CouncilCounts({
	regions,
	prefix,
	geography,
}: {
	regions: {
		region: NamedRef;
		councils: { council: AreaProfile; count: number }[];
	}[];
	prefix: string;
	geography: "parish" | "builtUpArea";
}) {
	return regions.map(({ region, councils }) => (
		<section key={region.id}>
			<H3 id={`${prefix}-${region.id}`}>
				{region.label}
				<Count
					count={councils.reduce(
						(total, { count }) => total + count,
						0,
					)}
				/>
			</H3>
			<ul className="columns-2 gap-x-6 wrap-break-word text-[14px] sm:columns-3 *:break-inside-avoid *:py-0.5">
				{councils.map(({ council, count }) => (
					<li key={council.code}>
						<IntentLink
							href={`/places/${council.code}#contains-${geography}`}
							className={linkClass}
						>
							{council.name}
						</IntentLink>{" "}
						<span className="text-slate-400">
							{count.toLocaleString("en-GB")}
						</span>
					</li>
				))}
			</ul>
		</section>
	));
}

export default async function PlacesPage() {
	const PLACE_INDEX = await loadPlaceIndex();
	const regions = await placeRegions();
	// Every current ward, by region and then by local authority.
	const councils = await loadAreaProfiles(
		PLACE_INDEX.areas
			.filter(
				([, , geography, , , lastYear]) =>
					geography === "localAuthority" && lastYear === null,
			)
			.map(([code]) => code),
	);
	const wards = PLACE_REGIONS.map((region) => ({
		region,
		councils: [...councils.values()]
			.filter((council) => regions.get(council.code) === region.id)
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((council) => ({
				council,
				wards:
					council.children.find((group) => group.geography === "ward")
						?.areas ?? [],
			}))
			.filter(({ wards }) => wards.length > 0),
	})).filter(({ councils }) => councils.length > 0);
	// How many parishes each council has. The names are on the council's own
	// page: over 11,000 links here would double an already long page.
	const parishes = PLACE_REGIONS.map((region) => ({
		region,
		councils: [...councils.values()]
			.filter((council) => regions.get(council.code) === region.id)
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((council) => ({
				council,
				count:
					council.children
						.find((group) => group.geography === "parish")
						?.areas?.filter((area) => !isUnparished(area.code))
						.length ?? 0,
			}))
			.filter(({ count }) => count > 0),
	})).filter(({ councils }) => councils.length > 0);
	// How many towns and villages each council holds most of, listed on its page.
	const settlements = PLACE_REGIONS.map((region) => ({
		region,
		councils: [...councils.values()]
			.filter((council) => regions.get(council.code) === region.id)
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((council) => ({
				council,
				count:
					council.children.find(
						(group) => group.geography === "builtUpArea",
					)?.count ?? 0,
			}))
			.filter(({ count }) => count > 0),
	})).filter(({ councils }) => councils.length > 0);
	const counts = PLACE_INDEX.areas.reduce<Record<string, number>>(
		(totals, [, , geography]) => ({
			...totals,
			[geography]: (totals[geography] ?? 0) + 1,
		}),
		{},
	);
	// Every postcode district, by the letters of its postcode area.
	const postcodeAreas = Map.groupBy(
		Object.keys((await loadPostcodeDistricts())?.districts ?? {}).sort(
			compareDistricts,
		),
		(district) => /^[A-Z]+/.exec(district)![0],
	);
	const towns = PLACE_INDEX.areas.filter(
		([, , geography]) => geography === "majorTownAndCity",
	);
	const policeForces = PLACE_INDEX.areas.filter(
		([, , geography, lastYear]) =>
			geography === "policeForceArea" && lastYear === null,
	);
	const named = NAMED_KINDS.map((kind) => ({
		kind,
		entries: PLACE_INDEX.named.filter((entry) => entry[2] === kind),
	})).filter(({ entries }) => entries.length > 0);
	const areas = AREA_SECTIONS.map(({ geography, prefix }) => ({
		geography,
		prefix,
		regions: PLACE_REGIONS.map((region) => ({
			region,
			entries: PLACE_INDEX.areas.filter(
				([code, , kind, , , lastYear]) =>
					kind === geography &&
					lastYear === null &&
					regions.get(code) === region.id,
			),
		})).filter(({ entries }) => entries.length > 0),
	}));

	return (
		<ReferencePage
			label="Places"
			groups={[
				{
					title: "Named places",
					links: named.map(({ kind }) => ({
						id: kind,
						title: namedKindName(kind, true),
					})),
				},
				...areas.map(({ geography, prefix, regions }) => ({
					title: geographyName(geography, true),
					links: regions.map(({ region }) => ({
						id: `${prefix}-${region.id}`,
						title: region.label,
					})),
				})),
				{
					title: "Major towns and cities",
					links: [{ id: "towns", title: "England and Wales" }],
				},
				{
					title: "Towns and villages",
					links: settlements.map(({ region }) => ({
						id: `settlements-${region.id}`,
						title: region.label,
					})),
				},
				{
					title: "Police force areas",
					links: [
						{ id: "police-forces", title: "England and Wales" },
					],
				},
				{
					title: "Wards",
					links: wards.map(({ region }) => ({
						id: `wards-${region.id}`,
						title: region.label,
					})),
				},
				{
					title: "Parishes",
					links: parishes.map(({ region }) => ({
						id: `parishes-${region.id}`,
						title: region.label,
					})),
				},
				...(postcodeAreas.size > 0
					? [
							{
								title: "Postcode districts",
								links: [
									{
										id: "postcodes",
										title: "By postcode area",
									},
								],
							},
						]
					: []),
			]}
			eyebrow="Places"
			title="Look up any place"
			lede={
				<>
					<p>
						One specific area: a ward, council, constituency or
						postcode.
					</p>
					<p className="mt-2 text-[14px] text-slate-500">
						Looking for kinds of area? See{" "}
						<Link href="/boundaries" className={linkClass}>
							Boundaries
						</Link>
						.
					</p>
					<p className="mt-4">
						Every ward, parish, local authority and Westminster
						constituency published since the archive began, current
						or abolished, the towns and villages of England and
						Wales, the police force areas, and the counties, regions
						and groupings people know them by. Each has a page with
						its map, its boundary history, what it sits within and
						borders, and the data published for it.
					</p>
					<div className="mt-8">
						<PlaceSearch />
					</div>
					<p className="mt-3 text-[13px] text-slate-500">
						{PLACE_INDEX.areas.length.toLocaleString("en-GB")}{" "}
						areas:{" "}
						{(
							[
								"ward",
								"parish",
								"localAuthority",
								"constituency",
								"majorTownAndCity",
								"builtUpArea",
								"policeForceArea",
							] as const
						)
							.map(
								(geography) =>
									`${(counts[geography] ?? 0).toLocaleString("en-GB")} ${geographyNoun(geography, true)}`,
							)
							.join(", ")}
						, and {PLACE_INDEX.named.length} named places.
					</p>
				</>
			}
		>
			<H2 id="named-places">Named places</H2>
			<P>
				The places people know areas by, from nations and regions to
				ceremonial and historic counties and groupings of councils. Each
				lists its local authorities and their wards.
			</P>
			{named.map(({ kind, entries }) => (
				<section key={kind}>
					<H3 id={kind}>
						{namedKindName(kind, true)}
						<Count count={entries.length} />
					</H3>
					<PlaceList entries={entries} />
				</section>
			))}

			{areas.map(({ geography, prefix, regions }) => (
				<section key={geography}>
					<H2 id={prefix}>
						Current {geographyNoun(geography, true)}
					</H2>
					<P>
						{geography === "localAuthority"
							? "Those no longer in use can be found by searching."
							: "The constituencies of the 2024 general election. Those no longer in use can be found by searching."}
					</P>
					{regions.map(({ region, entries }) => (
						<section key={region.id}>
							<H3 id={`${prefix}-${region.id}`}>
								{region.label}
								<Count count={entries.length} />
							</H3>
							<p className="-mt-1 mb-3 text-[13px] text-slate-500">
								<Link
									href={`/places/${region.id}`}
									className={linkClass}
								>
									{region.label}
								</Link>
								, with every ward
							</p>
							<PlaceList entries={entries} />
						</section>
					))}
				</section>
			))}

			<H2 id="towns">
				Major towns and cities
				<Count count={towns.length} />
			</H2>
			<P>
				The largest towns and cities in England and Wales, as ONS drew
				them in 2015 from their built-up areas rather than council
				boundaries. Each page lists the wards inside it.
			</P>
			<PlaceList entries={towns} />

			<H2 id="settlements">
				Towns and villages
				<Count count={counts.builtUpArea ?? 0} />
			</H2>
			<P>
				Every built-up area of England and Wales, from hamlets to
				cities, as ONS drew them in 2022. Each council links to the list
				of those it holds most of; one split more evenly between
				councils can be found by searching.
			</P>
			<CouncilCounts
				regions={settlements}
				prefix="settlements"
				geography="builtUpArea"
			/>

			<H2 id="police-forces">
				Police force areas
				<Count count={policeForces.length} />
			</H2>
			<P>
				The areas of the territorial police forces of England and Wales.
				Each page lists the local authorities the force covers. Scotland
				and Northern Ireland each have a single national force.
			</P>
			<PlaceList entries={policeForces} />

			<H2 id="wards">Current wards</H2>
			<P>
				Every ward in the latest boundaries, by local authority. Wards
				no longer in use can be found by searching.
			</P>
			{wards.map(({ region, councils }) => (
				<section key={region.id}>
					<H3 id={`wards-${region.id}`}>
						{region.label}
						<Count
							count={councils.reduce(
								(total, { wards }) => total + wards.length,
								0,
							)}
						/>
					</H3>
					{councils.map(({ council, wards }) => (
						<div key={council.code} className="mb-5">
							<h4 className="mb-1.5 text-[14.5px] font-semibold text-slate-800">
								<IntentLink
									href={`/places/${council.code}`}
									className={linkClass}
								>
									{council.name}
								</IntentLink>
							</h4>
							<ul className="columns-2 gap-x-6 wrap-break-word text-[13.5px] sm:columns-3 *:break-inside-avoid *:py-px">
								{wards.map((ward) => (
									<li key={ward.code}>
										<IntentLink
											href={`/places/${ward.code}`}
											className={linkClass}
										>
											{ward.name}
										</IntentLink>
									</li>
								))}
							</ul>
						</div>
					))}
				</section>
			))}

			<H2 id="parishes">Current parishes</H2>
			<P>
				The civil parishes of England and the communities of Wales, by
				local authority. Each links to the list of its parishes.
				Councils with none are left out, and those no longer in use can
				be found by searching.
			</P>
			<CouncilCounts
				regions={parishes}
				prefix="parishes"
				geography="parish"
			/>

			{postcodeAreas.size > 0 && (
				<>
					<H2 id="postcodes">Postcode districts</H2>
					<P>
						Every postcode district with a live postcode in England,
						Scotland and Wales, by postcode area. Each page shows
						the wards, councils and constituencies its postcodes
						fall in.
					</P>
					<dl className="space-y-1.5 text-[13.5px]">
						{[...postcodeAreas].map(([area, districts]) => (
							<div key={area} className="flex gap-3">
								<dt className="w-8 shrink-0 font-semibold text-slate-800">
									{area}
								</dt>
								<dd className="min-w-0">
									{districts.map((district, at) => (
										<span key={district}>
											{at > 0 && ", "}
											<IntentLink
												href={`/places/postcodes/${district}`}
												className={linkClass}
											>
												{district}
											</IntentLink>
										</span>
									))}
								</dd>
							</div>
						))}
					</dl>
				</>
			)}
		</ReferencePage>
	);
}
