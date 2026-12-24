import type { Metadata } from "next";
import Link from "next/link";
import { ChartHint } from "@/components/charts/ChartPlot";
import { Breadcrumbs, Sheet } from "@/components/docs/Page";
import { HistoryCard } from "@/components/history/HistoryCard";
import Navigation from "@/components/navigation/Navigation";
import PlaceSearch from "@/components/places/PlaceSearch";
import { MeasureCard } from "@/components/topics/MeasureCard";
import { TopicRanking } from "@/components/topics/TopicRanking";
import { findingPath } from "@/lib/discover/findings";
import { pageMetadata } from "@/lib/site";
import { topicPath } from "@/lib/topics/topicList";
import { findTopicPage, TOPIC_PAGES } from "@/lib/topics/topicPages";

// Only the slugs below are pages, so each param is a topic's.
type Params = Promise<{ slug: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
	return TOPIC_PAGES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { slug } = await params;
	const { title, description } = findTopicPage(slug)!;
	return pageMetadata({
		subject: title,
		description,
		path: topicPath(slug),
	});
}

const headingClass = "text-[20px] font-semibold tracking-tight text-slate-900";

export default async function TopicPage({ params }: { params: Params }) {
	const { slug } = await params;
	const { label, title, parent, charts, inDepth, measures } =
		findTopicPage(slug)!;
	const { findings, rankings, meanings } = inDepth ?? {};
	const measureCards = measures.length > 0 && (
		<section className={charts.length > 0 ? "mt-14" : "mt-8"}>
			<h2
				className={
					charts.length > 0 ? `mb-4 ${headingClass}` : "sr-only"
				}
			>
				{inDepth ? `More on ${label.toLowerCase()}` : "By area"}
			</h2>
			<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
				{measures.map((measure) => (
					<MeasureCard key={measure.href} measure={measure} />
				))}
			</div>
		</section>
	);
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<Breadcrumbs
						trail={[
							{ label: "Topics", href: "/topics" },
							...(parent ? [parent] : []),
							{ label: title },
						]}
					/>
					<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
						{title}
					</h1>
					{charts.length > 0 && (
						<div className="mt-8">
							<div className="space-y-14">
								{charts.map((chart) => (
									<HistoryCard
										key={chart.id}
										{...chart}
										links={[]}
										alone
									/>
								))}
							</div>
							<p className="mt-3 text-[13px] text-slate-500">
								<ChartHint />
							</p>
							{findings?.map((finding) => (
								<p
									key={finding.slug}
									className="mt-3 text-[15px]"
								>
									<Link
										href={findingPath(finding)}
										className="font-medium text-slate-900 link-underline"
									>
										{finding.title}
									</Link>
								</p>
							))}
						</div>
					)}
					{!inDepth && measureCards}
					<section className="mt-14 max-w-[760px]">
						<h2 className={`mb-3 ${headingClass}`}>
							Look up your area
						</h2>
						<PlaceSearch />
					</section>
					{rankings?.map((ranking) => (
						<TopicRanking key={ranking.map} ranking={ranking} />
					))}
					{inDepth && measureCards}
					{meanings && (
						<section className="mt-14 max-w-[760px]">
							<h2 className={`mb-3 ${headingClass}`}>
								What it means
							</h2>
							<dl className="space-y-3 text-[16px] leading-relaxed">
								{meanings.map(({ term, meaning }) => (
									<div key={term}>
										<dt className="font-semibold text-slate-900">
											{term}
										</dt>
										<dd>{meaning}</dd>
									</div>
								))}
							</dl>
						</section>
					)}
				</Sheet>
			</main>
		</div>
	);
}
