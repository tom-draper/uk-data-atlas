import type { Metadata } from "next";
import Link from "next/link";
import { FindingPage } from "@/components/discover/FindingPage";
import PlaceSearch from "@/components/places/PlaceSearch";
import {
	LIFE_EXPECTANCY_FINDING as FINDING,
	findingPath,
} from "@/lib/discover/findings";
import { LIFE_TABLES } from "@/lib/discover/lifeExpectancy";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: FINDING.title,
	description: FINDING.standfirst,
	path: findingPath(FINDING),
	image: null,
});

export default function LifeExpectancyFinding() {
	return (
		<FindingPage
			finding={FINDING}
			source={
				<>
					Source:{" "}
					<a href={LIFE_TABLES.url} className="link-underline">
						{LIFE_TABLES.publisher}, {LIFE_TABLES.name}
					</a>
					, {LIFE_TABLES.published}, Open Government Licence.
				</>
			}
		>
			<PlaceSearch />
			<p className="mt-3 text-[15px]">
				<Link
					href="/maps/united-kingdom/life-expectancy"
					className="text-slate-900 link-underline"
				>
					Every council, ranked
				</Link>
			</p>
		</FindingPage>
	);
}
