import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/components/navigation/Navigation";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import ComparePicker from "@/components/places/ComparePicker";
import { compareHref } from "@/lib/places/compare";
import { loadPlaceIndex } from "@/lib/places/load";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Compare two places",
	description:
		"Put any two UK councils, wards, constituencies or towns side by side: population, area, density and key figures, with where each ranks.",
	path: "/places/compare",
});

/** Pairs people often weigh up, by area code. */
const EXAMPLES: [string, string][] = [
	["E08000025", "E08000003"],
	["S12000036", "S12000049"],
	["W06000015", "W06000011"],
	["N09000003", "N09000005"],
	["E08000012", "E08000021"],
	["E06000023", "E06000043"],
	["E07000008", "E07000178"],
	["E06000018", "E06000016"],
];

export default async function ComparePlacesIndexPage() {
	const names = new Map(
		(await loadPlaceIndex()).areas
			.filter(([, , , , , lastYear]) => lastYear === null)
			.map(([code, name]) => [code, name]),
	);
	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px]">
						<Eyebrow>Tools</Eyebrow>
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							Compare places
						</h1>
						<p className="mt-4 text-[17px] leading-[1.7] text-slate-600">
							Put two places side by side to see how their
							population, area and key figures differ, and where
							each ranks in the UK.
						</p>
						<div className="mt-8">
							<ComparePicker />
						</div>
						<h2 className="mt-12 text-[20px] font-semibold tracking-tight text-slate-900">
							Try one of these
						</h2>
						<ul className="mt-3 grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
							{EXAMPLES.filter((pair) =>
								pair.every((code) => names.has(code)),
							).map(([a, b]) => (
								<li key={a}>
									<Link
										href={compareHref(a, b)}
										className="link-underline text-slate-800"
									>
										{names.get(a)} and {names.get(b)}
									</Link>
								</li>
							))}
						</ul>
					</div>
				</Sheet>
			</main>
		</div>
	);
}
