import type { Metadata } from "next";
import Corrections from "@/components/download/Corrections";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { COMPRESSED_SUFFIX } from "@uk-data-atlas/datasets/registry";
import Navigation from "@/components/navigation/Navigation";
import SunlitBackdrop from "@/components/docs/SunlitBackdrop";
import {
	Card,
	Eyebrow,
	Pill,
	SectionHeading,
	Sheet,
} from "@/components/docs/Page";
import { TextLink } from "@/components/docs/Prose";
import AskExample from "@/components/download/AskExample";
import BringYourData from "@/components/download/BringYourData";
import ConnectionPlot from "@/components/download/ConnectionPlot";
import CouncilFinder from "@/components/download/CouncilFinder";
import ElectionRibbon from "@/components/download/ElectionRibbon";
import EstimateCheck from "@/components/download/EstimateCheck";
import {
	CrosswalkSplit,
	Feature,
	Latest,
	SeatTrend,
	SourcedFigure,
} from "@/components/download/Features";
import PlaceMosaic from "@/components/download/PlaceMosaic";
import PlaceTwins from "@/components/download/PlaceTwins";
import PlaceZoom from "@/components/download/PlaceZoom";
import SchemaExplorer from "@/components/download/SchemaExplorer";
import ModuleSelector from "@/components/download/ModuleSelector";
import { DELIVERY } from "@/lib/download/checkout";
import { buildDiagram } from "@/lib/download/diagram";
import { readLatestFigures } from "@/lib/download/freshness.server";
import { readSchema, summarise } from "@/lib/download/schema.server";
import { readShowcase } from "@/lib/download/showcase.server";
import { loadDownloadCatalogue } from "@/lib/download/modules.server";
import {
	type ReleaseScale,
	readReleaseScale,
} from "@/lib/download/scale.server";
import {
	PRICING,
	PRICING_COPY,
	formatPrice,
	listPrice,
	tierOf,
} from "@/lib/download/pricing";
import {
	type DownloadModule,
	formatSize,
	hasDatabase,
} from "@/lib/download/selection";
import { paperCard } from "@/lib/docs/theme";
import { CONTACT_EMAIL, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "The atlas database",
	description:
		"The database behind the UK Data Atlas: every dataset cleaned and checked, kept on the boundaries it was published on and converted onto today's, with crosswalks, postcodes and boundaries, as SQLite and Parquet. Free during early access.",
	path: "/download",
});

/** Where data customers get in touch. */
const CONTACT = {
	email: CONTACT_EMAIL,
	issues: `${DELIVERY.repository}/issues`,
};

/** The ways the release maps one set of areas onto another. */
const CROSSWALK_KINDS = [
	"Which council each ward or neighbourhood sits in",
	"Which new areas replaced which old ones",
	"How areas that don't nest share people, homes and land",
];

const FAQ: { q: string; a: ReactNode }[] = [
	{
		q: "How often is it updated?",
		a: "A new release follows when sources publish new figures, so there is no fixed schedule. Each release is dated.",
	},
	{
		q: "Can I use it commercially?",
		a: "Yes. Every source licence allows commercial use. Keep the attribution statements in licences.json.",
	},
	{
		q: "What if I find an error?",
		a: (
			<>
				Open an issue on{" "}
				<TextLink href={CONTACT.issues}>GitHub</TextLink> with the area
				code, measure and period. Corrections go into the next release.
			</>
		),
	},
	{
		q: "Is this different from the API?",
		a: (
			<>
				It is the same data. The{" "}
				<TextLink href="/docs/v1">API</TextLink> answers questions one
				request at a time; the download gives you every table to run
				locally, offline and without limits.
			</>
		),
	},
	{
		q: "Why is it free?",
		a: "The atlas is in early access. Downloads are free while the format settles. Afterwards a release costs £49 once, or £149 a year for every release.",
	},
	{
		q: "Can I download an older release?",
		a: "Downloads serve the current release, and the previous one until the next is published. Releases you have downloaded are yours to keep.",
	},
];

/** Where the newest election's band ends in a build with no release date. */
const ELECTIONS_UNTIL = "2026-12-31";

/** The view the explorer opens on, the one to read statistics from. */
const FIRST_TABLE = "v_observation_default";

const formatDate = (date: string) =>
	new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});

function Section({
	id,
	title,
	aside,
	children,
}: {
	id: string;
	title: string;
	aside?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section aria-labelledby={id} className="mt-14">
			<SectionHeading id={id} aside={aside}>
				{title}
			</SectionHeading>
			{children}
		</section>
	);
}

/**
 * The databases of the release, as a folder listing with each file's size.
 * Sizes come from the module build, so the listing is the release itself.
 */
function ReleaseListing({
	modules,
	release,
	unpackedBytes,
}: {
	modules: readonly DownloadModule[];
	release: string;
	/** Null when the sizes are of databases not yet compressed. */
	unpackedBytes: number | null;
}) {
	const extension =
		unpackedBytes === null ? ".sqlite" : `.sqlite${COMPRESSED_SUFFIX}`;
	// Boundaries are GeoParquet files whichever format is chosen, not a database.
	const all = modules
		.filter(({ id }) => hasDatabase(id))
		.map((module) => ({
			id: module.id,
			label: module.label,
			bytes: module.bytes.sqlite,
		}));
	// A module not built as SQLite is left out. Without a build on this
	// machine every row shows, unmeasured.
	const built = all.filter(({ bytes }) => bytes !== null);
	const files = built.length > 0 ? built : all;
	const largest = Math.max(1, ...files.map(({ bytes }) => bytes ?? 0));
	const total = files.reduce((sum, { bytes }) => sum + (bytes ?? 0), 0);
	return (
		<figure
			className="min-w-0 overflow-hidden rounded-lg"
			style={paperCard}
		>
			<figcaption className="flex items-center justify-between gap-3 border-b border-slate-900/[0.07] px-4 py-3 font-mono text-[12px] text-slate-600">
				<span className="truncate">uk-data-atlas-{release}/sqlite</span>
				<span className="shrink-0 text-slate-500">
					{files.length} databases
				</span>
			</figcaption>
			<ul className="px-4 py-3 font-mono text-[12px] leading-none">
				{files.map(({ id, label, bytes }) => (
					<li
						key={id}
						title={label}
						className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-[5px] sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_4.5rem]"
					>
						<span className="truncate text-slate-800">
							atlas-{id}
							{extension}
						</span>
						<span
							aria-hidden
							className="hidden h-[5px] overflow-hidden rounded-full bg-slate-900/[0.07] sm:block"
						>
							{bytes !== null && (
								<span
									className="block h-full rounded-full bg-sky-600/70"
									style={{
										width: `${Math.max(1.5, (bytes / largest) * 100)}%`,
									}}
								/>
							)}
						</span>
						<span className="text-right whitespace-nowrap text-slate-500 tabular-nums">
							{bytes === null
								? "not measured"
								: formatSize(bytes)}
						</span>
					</li>
				))}
			</ul>
			{total > 0 && (
				<p className="flex justify-between gap-3 border-t border-slate-900/[0.07] px-4 py-3 font-mono text-[12px] text-slate-600">
					<span>Total</span>
					<span className="text-right tabular-nums">
						{formatSize(total)}
						{unpackedBytes !== null && (
							<span className="text-slate-500">
								, {formatSize(unpackedBytes)} unpacked
							</span>
						)}
					</span>
				</p>
			)}
			<p className="border-t border-slate-900/[0.07] px-4 py-3 text-[12.5px] text-slate-600">
				Join the ones you choose into a single{" "}
				<span className="font-mono text-[12px] text-slate-900">
					atlas.sqlite
				</span>
			</p>
		</figure>
	);
}

const grouped = (n: number) => n.toLocaleString("en-GB");

const millions = (n: number) =>
	`${(n / 1_000_000).toLocaleString("en-GB", { maximumFractionDigits: 1 })} million`;

/** The release counted from its own files: values, series and boundaries. */
function ScaleStrip({ scale }: { scale: ReleaseScale }) {
	const figures: { value: string; label: string }[] = [
		{ value: millions(scale.values), label: "values" },
		{ value: grouped(scale.published), label: "published series" },
		{ value: grouped(scale.converted), label: "converted series" },
		{ value: grouped(scale.modelled), label: "modelled series" },
		{
			value: grouped(scale.boundaryReleases),
			label: "boundary releases",
		},
		{ value: grouped(scale.crosswalks), label: "crosswalks" },
	];
	return (
		<dl className="mt-12 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-slate-900/[0.08] py-6 sm:grid-cols-3 lg:grid-cols-6">
			{figures.map(({ value, label }) => (
				<div key={label} className="flex flex-col-reverse justify-end">
					<dt className="mt-1.5 text-[13px] leading-[1.45] text-slate-500">
						{label}
					</dt>
					<dd className="text-[22px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}

export default async function DownloadPage() {
	const { modules, release, measured, unpackedBytes } =
		await loadDownloadCatalogue();
	const scale = readReleaseScale();
	const latest = readLatestFigures();
	const showcase = readShowcase();
	const schema = readSchema();
	const firstTable = schema?.find(({ name }) => name === FIRST_TABLE);
	const datasets = modules
		.filter((module) => module.kind === "theme")
		.reduce((sum, module) => sum + module.datasetCount, 0);
	const releaseLabel = release.date
		? formatDate(release.date)
		: "Development build";
	const entry = tierOf(PRICING);

	return (
		<div className="relative min-h-screen text-slate-700">
			<SunlitBackdrop />
			<div className="relative z-10">
				<Navigation />
				<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
					<Sheet>
						<div className="max-w-[1180px]">
							<div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-14">
								<div>
									<Eyebrow>UK Data Atlas</Eyebrow>
									<h1 className="text-[34px] leading-[1.08] text-balance font-semibold tracking-tight text-slate-900 sm:text-[48px]">
										The database <br />
										that powers it all
									</h1>
									<p className="mt-5 max-w-[520px] text-[17px] leading-[1.7] text-slate-600">
										{datasets} UK datasets, cleaned, checked
										and joined together. Download it and run
										it on your own machine.
									</p>
									<div className="mt-7 flex flex-wrap items-center gap-3">
										<a
											href="#modules"
											className="inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14.5px] font-medium text-white shadow-[0_8px_24px_rgba(15,23,42,0.18)] transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
										>
											Choose modules
										</a>
										{firstTable && (
											<a
												href="#schema"
												className="inline-flex items-center rounded-md border border-white/80 bg-white/55 px-4 py-2.5 text-[14.5px] font-medium text-slate-800 transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
											>
												Explore the schema
											</a>
										)}
									</div>
									<p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-slate-600">
										{PRICING.paymentsEnabled ? (
											<span>From {listPrice(entry)}</span>
										) : (
											<>
												<Pill tone="emerald">
													Free during early access
												</Pill>
												<span>
													Then from {listPrice(entry)}
												</span>
											</>
										)}
									</p>
									<p className="mt-2 text-[13.5px] text-slate-500">
										Release {releaseLabel}. {modules.length}{" "}
										modules.
									</p>
								</div>
								<ReleaseListing
									modules={modules}
									release={release.name}
									unpackedBytes={unpackedBytes}
								/>
							</div>
							{scale && <ScaleStrip scale={scale} />}

							{showcase && (
								<>
									<Feature
										id="finder"
										title="Find the right place"
										lede="Choose where to open, move or campaign. Set what matters and every council in England that misses the mark drops away."
									>
										<CouncilFinder
											councils={showcase.finder}
										/>
									</Feature>
									<Feature
										id="places"
										title="One place, every subject"
										lede="Homes, health, work, schools and votes usually come from different websites in different shapes. Here they share one area code, for every council."
									>
										<PlaceMosaic places={showcase.places} />
									</Feature>
									<Feature
										id="twins"
										title="Find a place like yours"
										lede="Every council gets a fingerprint from eight figures. Pick one and see which others match it most closely, wherever they are."
									>
										<PlaceTwins
											councils={showcase.councils}
										/>
									</Feature>
									<Feature
										id="connections"
										title="Spot the connection"
										lede="With every subject in one place, a hunch takes one query to check. Try one of these, or pair any two subjects yourself."
									>
										<ConnectionPlot
											councils={showcase.councils}
										/>
									</Feature>
								</>
							)}

							<Feature
								id="corrections"
								title="Corrections included"
								lede="Some published files need a small adjustment before their figures line up with everything else. Here are six we have made. The original files are never edited."
							>
								<Corrections />
							</Feature>

							{showcase && (
								<Feature
									id="elections"
									title="A century of elections"
									lede={`All ${showcase.elections.length} general elections since 1918, down to each constituency. Drag across to see how the country voted.`}
								>
									<ElectionRibbon
										elections={showcase.elections}
										until={release.date ?? ELECTIONS_UNTIL}
									/>
									<p className="mt-4 max-w-[760px] text-[13px] leading-[1.6] text-slate-500">
										Share of all UK votes. Each band is as
										wide as the time to the next election.
										Liberal covers the Liberal Party, the
										SDP-Liberal Alliance and the Liberal
										Democrats.
									</p>
								</Feature>
							)}

							<Feature
								id="trends"
								title="Trends that survive a boundary change"
								lede="Manchester Central was redrawn in 2024, so its older results describe a different place. The atlas estimates them again on the new boundary, and keeps the originals too."
								aside={<SeatTrend />}
							>
								<p className="mt-4 text-[14px] text-slate-500">
									Each row says whether it is published,
									converted or modelled. See{" "}
									<TextLink href="/docs/v1/guides/constituency#2019">
										how the estimates are made
									</TextLink>
									.
								</p>
							</Feature>

							<Feature
								id="zoom"
								title="From country to street"
								lede="Follow a figure from the whole country down to a few streets, one level at a time."
							>
								<PlaceZoom />
								<p className="mt-4 max-w-[760px] text-[13px] leading-[1.6] text-slate-500">
									Residents in mid-2024. The ward is an
									estimate, the neighbourhood is published and
									the rest add up published counts.
								</p>
							</Feature>

							<Feature
								id="crosswalks"
								title={
									scale
										? `${grouped(scale.crosswalks)} ready-made crosswalks`
										: "Ready-made crosswalks"
								}
								lede="Move your own figures between wards, councils, constituencies and years without building the lookups."
								aside={<CrosswalkSplit />}
							>
								<ul className="mt-5 grid gap-2.5 text-[15px] text-slate-700">
									{CROSSWALK_KINDS.map((kind) => (
										<li key={kind} className="flex gap-2.5">
											<Check
												aria-hidden
												className="mt-[3px] h-4 w-4 shrink-0 text-emerald-600"
											/>
											{kind}
										</li>
									))}
								</ul>
								<p className="mt-5 text-[14px] text-slate-500">
									<TextLink href="/docs/v1/concepts/crosswalks">
										How crosswalks work
									</TextLink>
								</p>
							</Feature>
							<EstimateCheck />

							<Feature
								id="ai"
								title="Let your AI do the digging"
								lede="The database explains itself: every table and column is described inside it, with worked queries to copy. A model can look up the real figure instead of remembering one."
							>
								<AskExample />
							</Feature>

							<Feature
								id="own-data"
								title="Bring your own data"
								lede="Start with a file of postcodes. Add their councils, wards and any figure held for them, all on your own computer with nothing uploaded."
							>
								<BringYourData />
							</Feature>

							{latest && (
								<Feature
									id="updated"
									title="Kept up to date for you"
									lede="When a publisher releases new figures, they are loaded, checked and moved onto today's boundaries, and a new dated release follows."
									aside={<Latest figures={latest} />}
								>
									<p className="mt-4 text-[14px] text-slate-500">
										The newest figures in this release for
										some of its {datasets} datasets.{" "}
										<TextLink href="/datasets">
											See them all
										</TextLink>
										.
									</p>
								</Feature>
							)}

							<Feature
								id="sources"
								title="Every figure shows its working"
								lede="Look up where any number came from, how it was converted and the credit to print beside it. Every source allows commercial use."
								aside={<SourcedFigure />}
							/>

							<Section
								id="modules"
								title="Choose modules"
								aside={
									measured
										? "Sizes from the latest module build"
										: "Sizes not measured in this build"
								}
							>
								<ModuleSelector
									modules={modules}
									release={release.name}
								/>
								<p className="mt-4 max-w-[760px] text-[14px] leading-[1.65] text-slate-600">
									Every download has a README, the licences
									and a SHA-256 checksum for each file. Map
									boundaries are on the{" "}
									<TextLink href="/boundaries">
										boundary pages
									</TextLink>
									, as PMTiles and GeoParquet.
								</p>
							</Section>

							<Section
								id="pricing"
								title="Pricing"
								aside={
									PRICING.paymentsEnabled
										? undefined
										: "Free during early access"
								}
							>
								<div className="grid gap-4 md:grid-cols-2">
									{PRICING.tiers.map((tier) => (
										<Card
											key={tier.id}
											className="flex flex-col p-6"
										>
											<h3 className="text-[15px] font-medium text-slate-900">
												{tier.label}
											</h3>
											<p className="mt-3 flex items-baseline gap-2">
												<span className="text-[40px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
													{tier.amountMinor === null
														? tier.placeholder
														: formatPrice(
																tier.amountMinor,
															)}
												</span>
												<span className="text-[14px] text-slate-500">
													per {tier.per}
												</span>
											</p>
											<p className="mt-2 text-[13.5px] text-slate-500">
												{tier.billing}
											</p>
											<p className="mt-4 text-[14px] leading-[1.6] text-slate-700">
												{tier.summary}
											</p>
											<ul className="mt-3 space-y-1.5 text-[14px] text-slate-600">
												{tier.includes.map((item) => (
													<li
														key={item}
														className="flex gap-2"
													>
														<Check
															aria-hidden
															className="mt-[3px] h-3.5 w-3.5 shrink-0 text-emerald-600"
														/>
														{item}
													</li>
												))}
											</ul>
											<div className="mt-auto flex flex-wrap items-center gap-3 pt-6">
												<a
													href="#modules"
													className="inline-flex items-center rounded-md bg-slate-900 px-3.5 py-2 text-[14px] font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
												>
													{PRICING.paymentsEnabled
														? "Choose modules"
														: "Download free"}
												</a>
												{!PRICING.paymentsEnabled && (
													<Pill tone="emerald">
														Free during early access
													</Pill>
												)}
											</div>
										</Card>
									))}
								</div>
								<p className="mt-4 max-w-[760px] text-[14px] leading-[1.65] text-slate-600">
									{PRICING_COPY.covers}{" "}
									{PRICING.paymentsEnabled
										? null
										: PRICING_COPY.earlyAccess}
								</p>
							</Section>

							<Section id="faq" title="Questions">
								<div className="max-w-[820px] divide-y divide-slate-900/[0.07]">
									{FAQ.map(({ q, a }) => (
										<details key={q} className="group py-1">
											<summary className="cursor-pointer list-none rounded-md py-2.5 text-[15px] font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 [&::-webkit-details-marker]:hidden">
												<span className="mr-2 inline-block text-slate-500 transition-transform group-open:rotate-90">
													›
												</span>
												{q}
											</summary>
											<p className="pb-3 pl-5 text-[14.5px] leading-[1.65] text-slate-600">
												{a}
											</p>
										</details>
									))}
								</div>
							</Section>

							<Section id="contact" title="Contact">
								<p className="max-w-[760px] text-[15px] leading-[1.7] text-slate-600">
									Need a module that is not here, a licence
									for your organisation, or delivery to your
									own storage? Email{" "}
									<TextLink href={`mailto:${CONTACT.email}`}>
										{CONTACT.email}
									</TextLink>
									. Files for a single dataset are on the{" "}
									<TextLink href="/docs/v1/downloads">
										downloads page
									</TextLink>
									.
								</p>
							</Section>

							{schema && firstTable && (
								<Feature
									id="schema"
									title="Explore the schema"
									lede="See how the main tables join, then look inside any of them. This is the full database, so choosing fewer modules gives you fewer tables."
								>
									<SchemaExplorer
										tables={schema.map(summarise)}
										initial={firstTable}
										diagram={buildDiagram(schema)}
									/>
								</Feature>
							)}
						</div>
					</Sheet>
				</main>
			</div>
		</div>
	);
}
