import type { Metadata } from "next";
import Link from "next/link";
import { FindingPage } from "@/components/discover/FindingPage";
import PlaceSearch from "@/components/places/PlaceSearch";
import {
	HOUSE_PRICE_FINDING as FINDING,
	findingPath,
} from "@/lib/discover/findings";
import { PRICES_AND_EARNINGS } from "@/lib/discover/housePrices";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: FINDING.title,
	description: FINDING.standfirst,
	path: findingPath(FINDING),
	image: null,
});

export default function HousePriceFinding() {
	return (
		<FindingPage
			finding={FINDING}
			source={
				<>
					Source:{" "}
					<a
						href={PRICES_AND_EARNINGS.url}
						className="link-underline"
					>
						{PRICES_AND_EARNINGS.publisher},{" "}
						{PRICES_AND_EARNINGS.name}
					</a>
					, {PRICES_AND_EARNINGS.published}, Open Government Licence.
				</>
			}
		>
			<PlaceSearch />
			<p className="mt-3 text-[15px]">
				<Link
					href="/topics/house-prices"
					className="text-slate-900 link-underline"
				>
					House prices by area
				</Link>
			</p>
		</FindingPage>
	);
}
