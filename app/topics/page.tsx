import type { Metadata } from "next";
import Link from "next/link";
import { ChartLines } from "@/components/charts/LineChart";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import Navigation from "@/components/navigation/Navigation";
import { SubjectList } from "@/components/topics/SubjectList";
import { chartFigure } from "@/lib/charts/lineChart";
import { pageMetadata } from "@/lib/site";
import { TOPIC_GROUPS, topicPath } from "@/lib/topics/topicList";
import { TOPICS } from "@/lib/topics/topics";

export const metadata: Metadata = pageMetadata({
	subject: "Topics",
	description:
		"The latest official figures on each topic, how they have changed, and the areas with the highest and lowest.",
	path: "/topics",
});

export default function TopicsPage() {
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<Eyebrow>Topics</Eyebrow>
					<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
						The UK, topic by topic
					</h1>
					<div className="mt-8 grid gap-x-10 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
						{TOPIC_GROUPS.flatMap(({ label: group, topics }) =>
							topics.map(({ slug, label }) => {
								const { chart, latest } = TOPICS[slug].chart;
								return (
									<article key={slug} className="relative">
										<div className="relative mb-5 h-36">
											<ChartLines chart={chart} />
										</div>
										<p className="text-[13px] text-slate-500">
											{group}
										</p>
										<h2 className="mt-1 text-[20px] font-semibold tracking-tight text-slate-900">
											<Link
												href={topicPath(slug)}
												className="after:absolute after:inset-0 hover:underline"
											>
												{label}
											</Link>
										</h2>
										<p className="mt-1 text-[14.5px] text-slate-600">
											{chart.title}:{" "}
											{chart.series
												.map(({ name }, index) => {
													const figure = chartFigure(
														latest.values[index]!,
														chart,
													);
													return chart.series.length >
														1
														? `${name} ${figure}`
														: figure;
												})
												.join(", ")}{" "}
											{latest.when}
										</p>
									</article>
								);
							}),
						)}
					</div>
					<h2 className="mt-16 mb-6 text-[24px] font-semibold tracking-tight text-slate-900">
						All topics
					</h2>
					<SubjectList />
				</Sheet>
			</main>
		</div>
	);
}
