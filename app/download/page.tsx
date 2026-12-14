import type { Metadata } from "next";
import Link from "next/link";
import {
	Bot,
	Check,
	Database,
	GitBranch,
	LayoutDashboard,
	Link2,
	ScrollText,
	ShieldCheck,
} from "lucide-react";
import type { ReactNode } from "react";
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
import { DELIVERY } from "@/lib/download/checkout";
import { loadDownloadCatalogue } from "@/lib/download/modules.server";
import { PRICING, PRICING_COPY, listPrice } from "@/lib/download/pricing";
import { formatSize, totalSize } from "@/lib/download/selection";
import { inkPanel } from "@/lib/docs/theme";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Get the data",
	description:
		"Download the UK Data Atlas as files: every dataset harmonised to current area codes, with crosswalks, postcodes and boundaries, as SQLite and Parquet. Free during early access.",
	path: "/download",
});

/** PLACEHOLDER: a contact address for data customers is not set up yet. */
const CONTACT = {
	email: "data@example.com",
	issues: `${DELIVERY.repository}/issues`,
};

const USE_CASES: { icon: typeof Database; title: string; body: string }[] = [
	{
		icon: Database,
		title: "Query it with SQL",
		body: "Open the SQLite file, or point DuckDB at the Parquet views. No API calls, no rate limits.",
	},
	{
		icon: LayoutDashboard,
		title: "Build an app or dashboard",
		body: "Ship the data with your product. Every table is keyed by area code and period.",
	},
	{
		icon: Bot,
		title: "Give a local AI the facts",
		body: "The catalogue tables describe every measure, source and licence, so an agent can find its own way.",
	},
	{
		icon: Link2,
		title: "Join your own data",
		body: "Match by postcode, such as SW1A 1AA, or by any area code, current or retired.",
	},
];

const REASONS: { title: string; body: string }[] = [
	{
		title: "One set of codes",
		body: "Every source mapped to current GSS codes, whatever boundary year it was published on.",
	},
	{
		title: "Crosswalks included",
		body: "Move figures between boundary releases and geography levels with published weights.",
	},
	{
		title: "Checked values",
		body: "Totals reconciled against the publisher, and gaps marked rather than filled.",
	},
	{
		title: "Regular releases",
		body: "Dated releases as sources update, with a changelog of what moved.",
	},
	{
		title: "Attribution handled",
		body: "The licence and attribution statement of every source, ready to print.",
	},
];

const FAQ: { q: string; a: ReactNode }[] = [
	{
		q: "How often is it updated?",
		// PLACEHOLDER: confirm the release cadence before launch.
		a: "A new release follows when sources publish new figures. Each release is dated and its changelog lists what changed.",
	},
	{
		q: "Can I use it commercially?",
		a: "Yes. Every source licence allows commercial use. Keep the attribution statements in licences.json, and note that the ShareAlike module asks you to publish adaptations of it under CC BY-SA 3.0.",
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
		q: "Can I build it myself?",
		a: (
			<>
				Yes. The pipeline is open source, and the same commands produce
				the same files. See the{" "}
				<TextLink href={DELIVERY.repository}>repository</TextLink>.
			</>
		),
	},
];

/** The release tree, as the README written by `pnpm data:dist` describes it. */
const LAYOUT = (release: string) => `uk-data-atlas-${release}/
  README.md  catalogue.json  licences.json  CHANGELOG.md
  <module>/README.md          sources and licences
  sqlite/
    atlas-<module>.manifest.json   files, rows, SHA-256
    atlas-<module>.sqlite     core, or a module that attaches to it
  <module>/parquet/<table>.parquet
  duckdb-views.sql            one DuckDB view per table`;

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

export default async function DownloadPage() {
	const { modules, release, measured } = await loadDownloadCatalogue();
	const datasets = modules
		.filter((module) => module.kind === "theme")
		.reduce((sum, module) => sum + module.datasetCount, 0);
	const everything = totalSize(
		modules,
		modules.map(({ id }) => id),
		["sqlite"],
	);
	const releaseLabel = release.date
		? formatDate(release.date)
		: "Development build";

	return (
		<div className="relative min-h-screen text-slate-700">
			<SunlitBackdrop />
			<div className="relative z-10">
				<Navigation />
				<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
					<Sheet>
						<div className="max-w-[1180px]">
							<Eyebrow>Get the data</Eyebrow>
							<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
								The whole atlas, as files
							</h1>
							<p className="mt-4 max-w-[720px] text-[17px] leading-[1.7] text-slate-600">
								Every UK Data Atlas dataset on one set of area
								codes, with the crosswalks, postcodes and
								boundaries that join them, as SQLite and Parquet
								you can run anywhere.
							</p>
							<div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-slate-600">
								<Pill tone="emerald">
									Free during early access
								</Pill>
								<span>Release {releaseLabel}</span>
								<span aria-hidden className="hidden sm:inline">
									·
								</span>
								<span>{modules.length} modules</span>
								<span aria-hidden className="hidden sm:inline">
									·
								</span>
								<span>{datasets} datasets</span>
								{everything.bytes > 0 && (
									<>
										<span
											aria-hidden
											className="hidden sm:inline"
										>
											·
										</span>
										<span>
											{formatSize(everything.bytes)} as
											SQLite
										</span>
									</>
								)}
							</div>
							<a
								href="#modules"
								className="mt-6 inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-[14.5px] font-medium text-white shadow-sm hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
							>
								Choose modules
							</a>

							<ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
								{USE_CASES.map(
									({ icon: Icon, title, body }) => (
										<li key={title}>
											<Card className="h-full p-4">
												<Icon
													aria-hidden
													className="h-5 w-5 text-slate-500"
												/>
												<h2 className="mt-3 text-[15px] font-medium text-slate-900">
													{title}
												</h2>
												<p className="mt-1 text-[13.5px] leading-[1.6] text-slate-600">
													{body}
												</p>
											</Card>
										</li>
									),
								)}
							</ul>

							<Section
								id="why"
								title="Why not go to the sources?"
							>
								<ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
									{REASONS.map(({ title, body }) => (
										<li key={title} className="flex gap-3">
											<Check
												aria-hidden
												className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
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
									))}
								</ul>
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
								<div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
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
									<ul className="space-y-4 text-[14.5px] leading-[1.6] text-slate-600">
										<li>
											<strong className="font-medium text-slate-900">
												Dated releases.
											</strong>{" "}
											This one is {releaseLabel}. Files of
											one release never change.
										</li>
										<li>
											<strong className="font-medium text-slate-900">
												Checksums.
											</strong>{" "}
											Each module manifest lists the
											SHA-256 and row counts of its files.
										</li>
										<li>
											<strong className="font-medium text-slate-900">
												Changelog.
											</strong>{" "}
											CHANGELOG.md says what moved. API
											changes are in the{" "}
											<TextLink href="/docs/v1/changelog">
												changelog
											</TextLink>
											.
										</li>
										<li>
											<strong className="font-medium text-slate-900">
												Boundaries.
											</strong>{" "}
											PMTiles and GeoParquet per release
											are on each{" "}
											<TextLink href="/boundaries">
												boundary page
											</TextLink>
											.
										</li>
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
								<div className="grid gap-3 sm:grid-cols-2">
									{PRICING.tiers.map((tier) => (
										<Card key={tier.id} className="p-5">
											<div className="flex items-baseline justify-between gap-3">
												<h3 className="text-[15px] font-medium text-slate-900">
													{tier.label}
												</h3>
												<span className="text-[15px] text-slate-500 tabular-nums">
													{listPrice(tier)}
												</span>
											</div>
											<p className="mt-1 text-[13.5px] text-slate-600">
												{tier.summary}
											</p>
											<ul className="mt-3 space-y-1.5 text-[13.5px] text-slate-600">
												{tier.includes.map((item) => (
													<li
														key={item}
														className="flex gap-2"
													>
														<Check
															aria-hidden
															className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
														/>
														{item}
													</li>
												))}
											</ul>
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

							<Section id="trust" title="Open by design">
								<ul className="grid gap-3 sm:grid-cols-3">
									<li>
										<Card className="h-full p-4">
											<ScrollText
												aria-hidden
												className="h-5 w-5 text-slate-500"
											/>
											<h3 className="mt-3 text-[15px] font-medium text-slate-900">
												Sources and licences
											</h3>
											<p className="mt-1 text-[13.5px] leading-[1.6] text-slate-600">
												Every figure names its
												publisher. Browse them on the{" "}
												<TextLink href="/datasets">
													datasets
												</TextLink>{" "}
												pages.
											</p>
										</Card>
									</li>
									<li>
										<Card className="h-full p-4">
											<GitBranch
												aria-hidden
												className="h-5 w-5 text-slate-500"
											/>
											<h3 className="mt-3 text-[15px] font-medium text-slate-900">
												Reproducible
											</h3>
											<p className="mt-1 text-[13.5px] leading-[1.6] text-slate-600">
												The pipeline is{" "}
												<TextLink
													href={DELIVERY.repository}
												>
													open source
												</TextLink>
												. The same sources build the
												same files.
											</p>
										</Card>
									</li>
									<li>
										<Card className="h-full p-4">
											<ShieldCheck
												aria-hidden
												className="h-5 w-5 text-slate-500"
											/>
											<h3 className="mt-3 text-[15px] font-medium text-slate-900">
												Verifiable
											</h3>
											<p className="mt-1 text-[13.5px] leading-[1.6] text-slate-600">
												SHA-256 checksums for every
												file, and a changelog for every
												release.
											</p>
										</Card>
									</li>
								</ul>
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
