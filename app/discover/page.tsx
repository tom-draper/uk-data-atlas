import type { Metadata } from "next";
import Link from "next/link";
import { ChartLines } from "@/components/charts/LineChart";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import Navigation from "@/components/navigation/Navigation";
import { FINDINGS, findingDate, findingPath } from "@/lib/discover/findings";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Discover",
	description:
		"How the UK is changing, one chart at a time, from the official figures.",
	path: "/discover",
});

export default function DiscoverPage() {
	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px]">
						<Eyebrow>Discover</Eyebrow>
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							How the UK is changing, one chart at a time
						</h1>
					</div>
					<div className="mt-8 grid gap-x-10 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
						{FINDINGS.map((finding) => (
							<article
								key={finding.slug}
								className="relative flex flex-col"
							>
								<div className="relative mb-5 h-36">
									<ChartLines chart={finding.chart} />
								</div>
								<p className="text-[13px] text-slate-500">
									{finding.topic}, {findingDate(finding)}
								</p>
								<h2 className="mt-1 text-[20px] leading-snug font-semibold tracking-tight text-slate-900">
									<Link
										href={findingPath(finding)}
										className="after:absolute after:inset-0 hover:underline"
									>
										{finding.title}
									</Link>
								</h2>
								<p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
									{finding.standfirst}
								</p>
							</article>
						))}
					</div>
				</Sheet>
			</main>
		</div>
	);
}
