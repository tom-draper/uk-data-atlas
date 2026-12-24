import type { Metadata } from "next";
import Link from "next/link";
import { ChartHint } from "@/components/charts/ChartPlot";
import { Breadcrumbs, Sheet } from "@/components/docs/Page";
import { HistoryCard } from "@/components/history/HistoryCard";
import Navigation from "@/components/navigation/Navigation";
import PlaceSearch from "@/components/places/PlaceSearch";
import { TopicRanking } from "@/components/topics/TopicRanking";
import { findingPath } from "@/lib/discover/findings";
import { pageMetadata } from "@/lib/site";
import { TOPIC_SLUGS, topicPath, type TopicSlug } from "@/lib/topics/topicList";
import { TOPICS } from "@/lib/topics/topics";

// Only the slugs below are pages, so each param is a topic's.
type Params = Promise<{ slug: TopicSlug }>;

export const dynamicParams = false;

export function generateStaticParams() {
	return TOPIC_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { slug } = await params;
	const { title, description } = TOPICS[slug];
	return pageMetadata({
		subject: title,
		description,
		path: topicPath(slug),
	});
}

const headingClass = "text-[20px] font-semibold tracking-tight text-slate-900";

export default async function TopicPage({ params }: { params: Params }) {
	const { slug } = await params;
	const { title, chart, findings, rankings, meanings } = TOPICS[slug];
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<Breadcrumbs
						trail={[
							{ label: "Topics", href: "/topics" },
							{ label: title },
						]}
					/>
					<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
						{title}
					</h1>
					<div className="mt-8">
						<HistoryCard {...chart} links={[]} alone />
						<p className="mt-3 text-[13px] text-slate-500">
							<ChartHint />
						</p>
						{findings?.map((finding) => (
							<p key={finding.slug} className="mt-3 text-[15px]">
								<Link
									href={findingPath(finding)}
									className="font-medium text-slate-900 link-underline"
								>
									{finding.title}
								</Link>
							</p>
						))}
					</div>
					<section className="mt-14 max-w-[760px]">
						<h2 className={`mb-3 ${headingClass}`}>
							Look up your area
						</h2>
						<PlaceSearch />
					</section>
					{rankings.map((ranking) => (
						<TopicRanking key={ranking.map} ranking={ranking} />
					))}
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
				</Sheet>
			</main>
		</div>
	);
}
