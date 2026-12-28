import type { Metadata } from "next";
import Link from "next/link";
import {
	Bot,
	CalendarDays,
	ChartColumn,
	Check,
	Database,
	FileCheck2,
	GitBranch,
	History,
	LayoutDashboard,
	Map as MapIcon,
	MapPin,
	ScrollText,
	ShieldCheck,
} from "lucide-react";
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
import ModuleSelector from "@/components/download/ModuleSelector";
import {
	type BoundaryFiles,
	readBoundaryFiles,
} from "@/lib/download/boundaries.server";
import { DELIVERY } from "@/lib/download/checkout";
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
import { inkPanel } from "@/lib/docs/theme";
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

/** The preparation done before a release ships, so buyers skip it. */
const PREPARED = [
	"Cleaned and repaired, not raw files",
	"Rates and estimates calculated for you",
	"Original boundaries kept, today's added",
	"Totals checked against publishers",
];

/** What a buyer can do with a release, each grounded in data it ships. */
const USE_CASES: { icon: typeof Database; title: string; body: string }[] = [
	{
		icon: ChartColumn,
		title: "Compare every area at once",
		body: "Rank every council on house prices, child poverty and life expectancy side by side, in one query.",
	},
	{
		icon: History,
		title: "Keep trends through boundary changes",
		body: "Bring older figures onto today's areas through the crosswalks, so a trend survives redrawn boundaries.",
	},
	{
		icon: MapPin,
		title: "Enrich your own records",
		body: "Add area figures to customer, patient or site lists from a postcode, such as SW1A 1AA, or any area code, current or retired.",
	},
	{
		icon: LayoutDashboard,
		title: "Power a product or dashboard",
		body: "Ship the data inside an app, report or internal tool, with no API keys, rate limits or per-call costs.",
	},
	{
		icon: Bot,
		title: "Ground an AI in real figures",
		body: "Give a local model the tables and catalogue so its answers use published numbers and name their source.",
	},
	{
		icon: FileCheck2,
		title: "Publish work that can be rerun",
		body: "Releases are dated and every figure names its publisher, so a report or paper can be checked and repeated.",
	},
];

/** The ways the release maps one set of areas onto another. */
const CROSSWALK_KINDS: { title: string; body: string }[] = [
	{
		title: "Containment",
		body: "Which council each ward or LSOA sits in, checked so every area has exactly one parent.",
	},
	{
		title: "Official lookups",
		body: "Which new areas replaced which old ones, as the publisher issued them.",
	},
	{
		title: "Weighted overlaps",
		body: "How areas that don't nest share people, homes and land, with weights that add up to 1.",
	},
];

/**
 * One real split from the population-overlap crosswalk between 2024
 * constituencies and 2025 councils, shown as an example. Weights by residents.
 */
const CROSSWALK_EXAMPLE = {
	from: "Arundel and South Downs",
	fromKind: "Constituency, 2024 boundaries",
	to: [
		{ name: "Horsham", weight: 0.436 },
		{ name: "Chichester", weight: 0.37 },
		{ name: "Arun", weight: 0.194 },
	],
};

/** What joining the sources yourself involves, beside what the atlas does. */
const COMPARISON: { topic: string; sources: string; atlas: string }[] = [
	{
		topic: "Area codes",
		sources: "Each publisher uses the boundaries of the year it published.",
		atlas: "Figures kept on their published boundaries and converted onto today's where a sound conversion exists.",
	},
	{
		topic: "Boundary changes",
		sources: "Build your own lookups when councils and wards merge.",
		atlas: "Crosswalks between releases, with published weights.",
	},
	{
		topic: "Postcodes",
		sources: "Download a separate lookup and join it yourself.",
		atlas: "Postcodes linked to every geography, current and retired.",
	},
	{
		topic: "Quality",
		sources: "Trust each file as published.",
		atlas: "Totals reconciled against the publisher, gaps marked rather than filled.",
	},
	{
		topic: "Updates",
		sources: "Watch dozens of pages for new figures.",
		atlas: "Dated releases, with a changelog of what moved.",
	},
	{
		topic: "Licences",
		sources: "Collect attribution source by source.",
		atlas: "Every licence and attribution statement in licences.json.",
	},
];

const included = (
	boundaryFiles: BoundaryFiles | null,
): { icon: typeof Database; title: string; body: ReactNode }[] => [
	{
		icon: CalendarDays,
		title: "Dated releases",
		body: "Files of one release never change. Keep your copy and results stay reproducible.",
	},
	{
		icon: ShieldCheck,
		title: "Checksums",
		body: "Each module manifest lists the SHA-256 and row count of its files.",
	},
	{
		icon: History,
		title: "Changelog",
		body: "CHANGELOG.md says what moved between releases.",
	},
	{
		icon: ScrollText,
		title: "Sources and licences",
		body: (
			<>
				Every figure names its publisher, as on the{" "}
				<TextLink href="/datasets">datasets</TextLink> pages.
			</>
		),
	},
	{
		icon: GitBranch,
		title: "Traceable conversions",
		body: "Each crosswalk records its inputs, method and validation checks, so any converted figure can be traced.",
	},
	{
		icon: MapIcon,
		title: "Boundaries",
		body: (
			<>
				PMTiles and GeoParquet for each release are on the{" "}
				<TextLink href="/boundaries">boundary pages</TextLink>.
				{boundaryFiles && (
					<>
						{" "}
						Across every release the PMTiles come to{" "}
						{formatSize(boundaryFiles.pmtiles.bytes)} and the
						full-detail GeoParquet to{" "}
						{formatSize(boundaryFiles.geoparquet.bytes)}; a typical
						release is{" "}
						{formatSize(boundaryFiles.pmtiles.medianBytes)} of
						PMTiles and{" "}
						{formatSize(boundaryFiles.geoparquet.medianBytes)} of
						GeoParquet.
					</>
				)}
			</>
		),
	},
];

const FAQ: { q: string; a: ReactNode }[] = [
	{
		q: "How often is it updated?",
		a: "A new release follows when sources publish new figures, so there is no fixed schedule. Each release is dated and its changelog lists what changed.",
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
				code, measure and period. Corrections go into the next release
				and its changelog.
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

/** The release tree, as the README written by `pnpm data:dist` describes it. */
const LAYOUT = (release: string) => `uk-data-atlas-${release}/
  README.md  catalogue.json  licences.json  CHANGELOG.md
  <module>/README.md          sources and licences
  sqlite/
    atlas-<module>.manifest.json   files, rows, SHA-256
    atlas-<module>.sqlite.zst  core, or a module that attaches to it
  <module>/parquet/<table>.parquet
  duckdb-views.sql            one DuckDB view per table`;

/**
 * A real query and its result from the module build, against core and the
 * politics module in one file. Manchester Central was redrawn in 2024, so
 * every result before 2024 is a notional estimate on the new boundary.
 */
const SEAT_EXAMPLE = {
	sql: `SELECT v.period, v.method,
  round(100.0 * v.value / t.value, 1) AS labour_share
FROM v_observation v
JOIN v_observation t
  ON t.dataset = v.dataset AND t.area_code = v.area_code
 AND t.release = v.release AND t.period = v.period
 AND t.measure = 'valid-votes'
WHERE v.dataset = 'general-election'
  AND v.measure = 'party-votes'
  AND v.members = 'party=lab'
  AND v.area_code = 'E14001352'
ORDER BY v.period;`,
	rows: [
		{ period: "2010-05-06", method: "modelled", share: 52.5 },
		{ period: "2015-05-07", method: "modelled", share: 59.6 },
		{ period: "2017-06-08", method: "modelled", share: 73.2 },
		{ period: "2019-12-12", method: "modelled", share: 65.7 },
		{ period: "2024-07-04", method: "published", share: 50.8 },
	],
};

/** The example query over its result, with the bar showing each share. */
function SeatExample() {
	return (
		<figure
			className="docs-code min-w-0 overflow-hidden rounded-lg"
			style={inkPanel}
		>
			<figcaption className="border-b border-white/[0.07] px-4 py-3 text-[12.5px] text-slate-400">
				SQLite, core and politics in one file
			</figcaption>
			<pre className="docs-scroll overflow-auto px-4 py-3.5 font-mono text-[12px] leading-[1.65] text-slate-200">
				<code>{SEAT_EXAMPLE.sql}</code>
			</pre>
			<table className="w-full border-t border-white/[0.07] font-mono text-[12px] text-slate-300">
				<thead>
					<tr className="text-left text-slate-500">
						<th
							scope="col"
							className="px-4 pt-3 pb-1.5 font-normal"
						>
							period
						</th>
						<th
							scope="col"
							className="px-2 pt-3 pb-1.5 font-normal"
						>
							method
						</th>
						<th
							scope="col"
							className="px-4 pt-3 pb-1.5 text-right font-normal"
						>
							labour_share
						</th>
					</tr>
				</thead>
				<tbody>
					{SEAT_EXAMPLE.rows.map(({ period, method, share }) => (
						<tr key={period}>
							<td className="px-4 py-1 tabular-nums">{period}</td>
							<td
								className={`px-2 py-1 ${method === "published" ? "text-emerald-300" : "text-sky-300"}`}
							>
								{method}
							</td>
							<td className="px-4 py-1">
								<span className="flex items-center justify-end gap-3">
									<span
										aria-hidden
										className="hidden h-[5px] w-24 overflow-hidden rounded-full bg-white/[0.06] sm:block"
									>
										<span
											className="block h-full rounded-full bg-sky-300/70"
											style={{ width: `${share}%` }}
										/>
									</span>
									<span className="tabular-nums">
										{share.toFixed(1)}
									</span>
								</span>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</figure>
	);
}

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

/** A real constituency split across councils, with its weights as bars. */
function CrosswalkExample() {
	const { from, fromKind, to } = CROSSWALK_EXAMPLE;
	return (
		<figure
			className="docs-code min-w-0 overflow-hidden rounded-lg"
			style={inkPanel}
		>
			<figcaption className="border-b border-white/[0.07] px-4 py-3">
				<span className="block text-[14px] font-medium text-slate-100">
					{from}
				</span>
				<span className="block text-[12.5px] text-slate-400">
					{fromKind}, into 2025 councils
				</span>
			</figcaption>
			<ul className="grid gap-3 px-4 py-4">
				{to.map(({ name, weight }) => (
					<li key={name}>
						<div className="flex justify-between text-[13px]">
							<span className="text-slate-200">{name}</span>
							<span className="font-mono text-[12px] text-slate-400 tabular-nums">
								{weight.toFixed(3)}
							</span>
						</div>
						<span
							aria-hidden
							className="mt-1.5 block h-[6px] overflow-hidden rounded-full bg-white/[0.06]"
						>
							<span
								className="block h-full rounded-full bg-sky-300/70"
								style={{ width: `${weight * 100}%` }}
							/>
						</span>
					</li>
				))}
			</ul>
			<p className="border-t border-white/[0.07] px-4 py-3 text-[12.5px] leading-[1.55] text-slate-400">
				Weighted by residents. The same split is also weighted by
				households, dwellings, postcodes and land area.
			</p>
		</figure>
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
			className="docs-code min-w-0 overflow-hidden rounded-lg"
			style={inkPanel}
		>
			<figcaption className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 font-mono text-[12px] text-slate-300">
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
						<span className="truncate text-slate-200">
							atlas-{id}
							{extension}
						</span>
						<span
							aria-hidden
							className="hidden h-[5px] overflow-hidden rounded-full bg-white/[0.06] sm:block"
						>
							{bytes !== null && (
								<span
									className="block h-full rounded-full bg-sky-300/70"
									style={{
										width: `${Math.max(1.5, (bytes / largest) * 100)}%`,
									}}
								/>
							)}
						</span>
						<span className="text-right whitespace-nowrap text-slate-400 tabular-nums">
							{bytes === null
								? "not measured"
								: formatSize(bytes)}
						</span>
					</li>
				))}
			</ul>
			{total > 0 && (
				<p className="flex justify-between gap-3 border-t border-white/[0.07] px-4 py-3 font-mono text-[12px] text-slate-300">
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
	const boundaryFiles = readBoundaryFiles();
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
									<p className="mt-5 max-w-[600px] text-[17px] leading-[1.7] text-slate-600">
										Every map, place page and API response
										on this site is built from it.{" "}
										{datasets} UK datasets, already cleaned
										and checked. Every figure stays on the
										boundaries it was published on, and is
										converted onto today's areas where that
										can be done soundly, with crosswalks
										across every boundary change and
										postcodes linked to every area. SQLite
										and Parquet you can run anywhere,
										offline and without limits.
									</p>
									<ul className="mt-5 grid gap-x-6 gap-y-2 text-[14.5px] text-slate-700 sm:grid-cols-2">
										{PREPARED.map((item) => (
											<li
												key={item}
												className="flex items-start gap-2"
											>
												<Check
													aria-hidden
													className="mt-[3px] h-4 w-4 shrink-0 text-emerald-600"
												/>
												{item}
											</li>
										))}
									</ul>
									<div className="mt-7 flex flex-wrap items-center gap-3">
										<a
											href="#modules"
											className="inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14.5px] font-medium text-white shadow-[0_8px_24px_rgba(15,23,42,0.18)] transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
										>
											Choose modules
										</a>
										<a
											href="#pricing"
											className="inline-flex items-center rounded-md border border-white/80 bg-white/55 px-4 py-2.5 text-[14.5px] font-medium text-slate-800 transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
										>
											See pricing
										</a>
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

							<Section
								id="example"
								title="One seat, five elections, one boundary"
							>
								<div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-14">
									<div className="max-w-[620px] text-[16px] leading-[1.7] text-slate-600">
										<p>
											Manchester Central was redrawn for
											the 2024 general election, so the
											published results before 2024 are
											for a different area. Comparing them
											with 2024 compares two places.
										</p>
										<p className="mt-4">
											The atlas keeps those results on the
											old boundary, as published, and adds
											notional results on the 2024
											boundary, built from ward-level
											local election results. Each row
											says which it is. The 2019 notionals
											are within half a percentage point
											of the House of Commons Library's
											published figures, on average across
											every seat in Great Britain.
										</p>
										<p className="mt-4 text-[14px] leading-[1.6] text-slate-500">
											The same holds beyond elections:
											series published on older wards,
											councils and constituencies are
											converted onto today's through the
											crosswalks, and the published
											originals stay alongside. The{" "}
											<TextLink href="/docs/v1/guides/constituency#2019">
												constituency guide
											</TextLink>{" "}
											covers when to use the notional
											results.
										</p>
									</div>
									<SeatExample />
								</div>
							</Section>

							<Section id="uses" title="What you can do with it">
								<ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
									{USE_CASES.map(
										({ icon: Icon, title, body }) => (
											<li key={title}>
												<Icon
													aria-hidden
													className="h-5 w-5 text-slate-500"
												/>
												<h3 className="mt-2.5 text-[15px] font-medium text-slate-900">
													{title}
												</h3>
												<p className="mt-1 text-[14px] leading-[1.6] text-slate-600">
													{body}
												</p>
											</li>
										),
									)}
								</ul>
							</Section>

							<Section
								id="crosswalks"
								title="Every boundary change, already bridged"
							>
								<div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-14">
									<div>
										<p className="max-w-[620px] text-[16px] leading-[1.7] text-slate-600">
											Wards merge, councils reorganise and
											constituencies are redrawn, so
											figures from different years rarely
											line up. The release ships the
											crosswalks between them, built from
											official lookups and boundary
											geometry, so you can move any figure
											between areas and years without
											building the lookups yourself.
										</p>
										<ul className="mt-6 grid gap-5">
											{CROSSWALK_KINDS.map(
												({ title, body }) => (
													<li
														key={title}
														className="flex gap-3"
													>
														<Check
															aria-hidden
															className="mt-[3px] h-4 w-4 shrink-0 text-emerald-600"
														/>
														<div>
															<h3 className="text-[15px] font-medium text-slate-900">
																{title}
															</h3>
															<p className="mt-0.5 text-[14px] leading-[1.6] text-slate-600">
																{body}
															</p>
														</div>
													</li>
												),
											)}
										</ul>
										<p className="mt-6 max-w-[620px] text-[14px] leading-[1.6] text-slate-500">
											Each crosswalk records its method
											and sources, and common conversions
											are backtested against published
											figures so you can see the error
											before you rely on it. How they work
											is in the{" "}
											<TextLink href="/docs/v1/concepts/crosswalks">
												crosswalk docs
											</TextLink>
											.
										</p>
									</div>
									<CrosswalkExample />
								</div>
							</Section>

							<Section
								id="why"
								title="Why not go to the sources?"
							>
								<Card className="overflow-hidden">
									<table className="w-full border-collapse text-left text-[14px] leading-[1.55]">
										<thead className="hidden sm:table-header-group">
											<tr className="border-b border-slate-900/[0.07] text-[13px] text-slate-500">
												<th
													scope="col"
													className="w-[18%] px-5 py-3 font-medium"
												>
													<span className="sr-only">
														Topic
													</span>
												</th>
												<th
													scope="col"
													className="w-[38%] px-5 py-3 font-medium"
												>
													From the sources
												</th>
												<th
													scope="col"
													className="px-5 py-3 font-medium text-slate-900"
												>
													In the atlas
												</th>
											</tr>
										</thead>
										<tbody>
											{COMPARISON.map(
												({ topic, sources, atlas }) => (
													<tr
														key={topic}
														className="grid border-b border-slate-900/[0.05] px-5 py-3.5 last:border-0 sm:table-row sm:p-0"
													>
														<th
															scope="row"
															className="font-medium text-slate-900 sm:px-5 sm:py-3.5"
														>
															{topic}
														</th>
														<td className="mt-1 text-slate-500 sm:mt-0 sm:px-5 sm:py-3.5">
															<span className="sm:hidden">
																Sources:{" "}
															</span>
															{sources}
														</td>
														<td className="mt-1 text-slate-800 sm:mt-0 sm:px-5 sm:py-3.5">
															<span className="flex gap-2">
																<Check
																	aria-hidden
																	className="mt-[3px] h-4 w-4 shrink-0 text-emerald-600"
																/>
																{atlas}
															</span>
														</td>
													</tr>
												),
											)}
										</tbody>
									</table>
								</Card>
							</Section>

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
							</Section>

							<Section id="contents" title="What you get">
								<div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
									<figure
										className="docs-code min-w-0 overflow-hidden rounded-md"
										style={inkPanel}
									>
										<figcaption className="border-b border-white/[0.07] px-4 py-2.5 text-[11.5px] font-medium tracking-wide text-slate-300">
											Release folder
										</figcaption>
										<pre className="docs-scroll overflow-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-slate-200">
											<code>{LAYOUT(release.name)}</code>
										</pre>
									</figure>
									<ul className="grid content-start gap-x-8 gap-y-5 sm:grid-cols-2">
										{included(boundaryFiles).map(
											({ icon: Icon, title, body }) => (
												<li
													key={title}
													className="flex gap-3"
												>
													<Icon
														aria-hidden
														className="mt-0.5 h-[18px] w-[18px] shrink-0 text-slate-500"
													/>
													<span>
														<span className="block text-[15px] font-medium text-slate-900">
															{title}
														</span>
														<span className="text-[14px] leading-[1.6] text-slate-600">
															{body}
														</span>
													</span>
												</li>
											),
										)}
									</ul>
								</div>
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
												<span className="mr-2 inline-block text-slate-400 transition-transform group-open:rotate-90">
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
									for your organisation, or a delivery to your
									own storage? Email{" "}
									<TextLink href={`mailto:${CONTACT.email}`}>
										{CONTACT.email}
									</TextLink>{" "}
									or open an issue on{" "}
									<TextLink href={CONTACT.issues}>
										GitHub
									</TextLink>
									. Per-dataset files are already on the{" "}
									<Link
										href="/docs/v1/downloads"
										className="text-slate-900 underline decoration-slate-900/25 underline-offset-2 hover:decoration-slate-900"
									>
										downloads page
									</Link>
									.
								</p>
							</Section>
						</div>
					</Sheet>
				</main>
			</div>
		</div>
	);
}
