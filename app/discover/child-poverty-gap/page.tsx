import type { Metadata } from "next";
import Link from "next/link";
import { FindingPage } from "@/components/discover/FindingPage";
import PlaceSearch from "@/components/places/PlaceSearch";
import {
	CHILD_POVERTY_FINDING as FINDING,
	findingPath,
} from "@/lib/discover/findings";
import { LOW_INCOME_FAMILIES } from "@/lib/discover/childPoverty";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: FINDING.title,
	description: FINDING.standfirst,
	path: findingPath(FINDING),
	image: null,
});

export default function ChildPovertyFinding() {
	return (
		<FindingPage
			finding={FINDING}
			source={
				<>
					Source:{" "}
					<a
						href={LOW_INCOME_FAMILIES.url}
						className="link-underline"
					>
						{LOW_INCOME_FAMILIES.publisher},{" "}
						{LOW_INCOME_FAMILIES.name}
					</a>
					, {LOW_INCOME_FAMILIES.published}, Open Government Licence.
				</>
			}
		>
			<PlaceSearch />
			<p className="mt-3 text-[15px]">
				<Link
					href="/maps/united-kingdom/child-poverty"
					className="text-slate-900 link-underline"
				>
					Child poverty by council
				</Link>
			</p>
		</FindingPage>
	);
}
