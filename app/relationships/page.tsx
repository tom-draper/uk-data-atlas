import type { Metadata } from "next";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import SunlitBackdrop from "@/components/docs/SunlitBackdrop";
import Navigation from "@/components/navigation/Navigation";
import RelationshipExplorer from "@/components/relationships/RelationshipExplorer";
import { datasetPageHref } from "@/lib/docs/navigation";
import { PLACE_REGIONS } from "@/lib/places/load";
import { MEASURES, type CouncilRow } from "@/lib/relationships/measures";
import { pageMetadata } from "@/lib/site";
import councils from "@/public/data/datasets/relationships.json";
import { getRegisteredDataset } from "@uk-data-atlas/datasets";

export const metadata: Metadata = pageMetadata({
	subject: "Relationships between UK council statistics",
	description:
		"Plot any two measures against each other across the UK's councils: pay, house prices, home ownership, age, child poverty, life expectancy, GCSE results and the Leave vote.",
	path: "/relationships",
});

const SOURCES = Object.fromEntries(
	MEASURES.map(({ dataset }) => [
		dataset,
		{
			label: getRegisteredDataset(dataset)!.title,
			href: datasetPageHref(dataset),
		},
	]),
);

const REGIONS = PLACE_REGIONS.map(({ id, label }) => ({ id, label }));

export default function RelationshipsPage() {
	return (
		<div className="relative min-h-screen text-slate-700">
			<SunlitBackdrop />
			<div className="relative z-10">
				<Navigation />
				<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
					<Sheet>
						<div className="max-w-[1240px]">
							<Eyebrow>Tools</Eyebrow>
							<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
								Relationships
							</h1>
							<p className="mt-4 max-w-[760px] text-[17px] leading-[1.7] text-slate-600">
								Pick two measures and see how they move together
								across the UK&apos;s councils.
							</p>
							<div className="mt-7">
								<RelationshipExplorer
									councils={
										councils as unknown as CouncilRow[]
									}
									regions={REGIONS}
									sources={SOURCES}
								/>
							</div>
						</div>
					</Sheet>
				</main>
			</div>
		</div>
	);
}
