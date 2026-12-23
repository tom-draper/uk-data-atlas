import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/components/navigation/Navigation";
import { Card, Eyebrow, Sheet } from "@/components/docs/Page";
import { loadCatalogue } from "@/lib/docs/catalogue";
import {
	boundaryEntries,
	datasetEntries,
	datasetsByTheme,
} from "@/lib/reference/entries";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Data",
	description:
		"The official statistics and boundaries behind the UK Data Atlas, by subject, with where each comes from and how to download them or use the API.",
	path: "/data",
});

const REPOSITORY = "https://github.com/tom-draper/uk-data-atlas";

export default async function DataPage() {
	const catalogue = await loadCatalogue();
	const datasets = datasetEntries(catalogue);
	const boundaries = boundaryEntries(catalogue).filter(
		({ releases }) => releases > 0,
	);
	const sections = [
		{
			title: "Datasets",
			href: "/datasets",
			body: `${datasets.length} sets of official statistics. See what each one measures, who publishes it and the years it covers.`,
		},
		{
			title: "Boundaries",
			href: "/boundaries",
			body: `${boundaries.length} kinds of area, from countries to neighbourhoods, and how each has changed over the years.`,
		},
		{
			title: "Download",
			href: "/download",
			body: "The whole atlas as a database to keep and use on your own computer.",
		},
		{
			title: "API",
			href: "/docs/v1",
			body: "For developers: look up places, postcodes and figures from your own code.",
		},
	];
	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px]">
						<Eyebrow>Data</Eyebrow>
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							The data behind the atlas
						</h1>
						<p className="mt-4 text-[17px] leading-[1.7] text-slate-600">
							Every figure here comes from an official source, and
							links back to it. Read about the data, or take it
							away and use it yourself.
						</p>
					</div>

					<div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
						{sections.map((section) => (
							<Card key={section.href} className="p-5">
								<h2 className="text-[18px] font-semibold text-slate-900">
									<Link
										href={section.href}
										className="link-underline"
									>
										{section.title}
									</Link>
								</h2>
								<p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
									{section.body}
								</p>
							</Card>
						))}
					</div>

					<section className="mt-12">
						<h2 className="text-[24px] font-semibold tracking-tight text-slate-900">
							Datasets by subject
						</h2>
						<div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
							{datasetsByTheme(datasets).map(
								({ theme, topics }) => (
									<div key={theme.id}>
										<h3 className="text-[16px] font-semibold text-slate-900">
											<Link
												href={`/datasets#theme-${theme.id}`}
												className="link-underline"
											>
												{theme.label}
											</Link>
										</h3>
										<p className="mt-1 text-[14px] leading-relaxed text-slate-500">
											{theme.description}
										</p>
										<ul className="mt-2 text-[14.5px] text-slate-600">
											{topics.map(
												({
													topic,
													datasets: inTopic,
												}) => (
													<li
														key={topic.id}
														className="py-0.5"
													>
														<Link
															href={`/datasets#topic-${topic.id}`}
															className="link-underline"
														>
															{topic.label}
														</Link>{" "}
														<span className="text-[13px] text-slate-400">
															{inTopic.length}
														</span>
													</li>
												),
											)}
										</ul>
									</div>
								),
							)}
						</div>
					</section>

					<p className="mt-12 text-[14px] text-slate-500">
						The atlas is built in the open. The code is on{" "}
						<a
							href={REPOSITORY}
							target="_blank"
							rel="noopener noreferrer"
							className="link-underline text-slate-700"
						>
							GitHub
						</a>
						.
					</p>
				</Sheet>
			</main>
		</div>
	);
}
