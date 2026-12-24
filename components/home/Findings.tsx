import Link from "next/link";
import { FindingShape } from "@/components/discover/FindingShape";
import { Section } from "@/components/home/Section";
import { FINDINGS, findingPath } from "@/lib/discover/findings";

/** The newest findings, each as its title over its chart. */
export function Findings() {
	return (
		<Section
			title="What the figures show"
			more={{ label: "See more in Discover", href: "/discover" }}
		>
			<ul className="mt-7 grid gap-x-10 border-t-2 border-slate-900 lg:grid-cols-3">
				{FINDINGS.slice(0, 3).map((finding) => (
					<li
						key={finding.slug}
						className="relative flex flex-col border-b border-slate-900/10 py-6"
					>
						<p className="text-[13px] text-slate-500">
							{finding.topic}
						</p>
						<h3 className="mt-1 mb-6 text-[20px] leading-snug font-semibold tracking-tight text-slate-900">
							<Link
								href={findingPath(finding)}
								className="after:absolute after:inset-0 hover:underline"
							>
								{finding.title}
							</Link>
						</h3>
						<div className="relative mt-auto h-32">
							<FindingShape chart={finding.chart} />
						</div>
					</li>
				))}
			</ul>
		</Section>
	);
}
