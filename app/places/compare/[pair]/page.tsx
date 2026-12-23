import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import Navigation from "@/components/navigation/Navigation";
import { Sheet } from "@/components/docs/Page";
import { ComparePlacesPage } from "@/components/places/ComparePlacesPage";
import { compareHref } from "@/lib/places/compare";
import { geographyName } from "@/lib/places/labels";
import { loadAreaProfiles } from "@/lib/places/load";
import { decodeParam } from "@/lib/utils/routeParams";
import { pageMetadata, titleCase } from "@/lib/site";
import { isAreaCode } from "@uk-data-atlas/catalogue/place-profile";

/** "E08000003-vs-E08000035". */
type Params = Promise<{ pair: string }>;

/** Any two areas of a kind make a pair, too many to build ahead of time. */
export function generateStaticParams() {
	return [];
}

const profilesOf = cache(async (a: string, b: string) => {
	const profiles = await loadAreaProfiles([a, b]);
	return [profiles.get(a), profiles.get(b)] as const;
});

/** The two areas, with the pair in its one written order. */
async function resolvePair(params: Params) {
	const raw = decodeParam((await params).pair);
	const codes = raw.toUpperCase().split("-VS-");
	if (codes.length !== 2 || !codes.every(isAreaCode)) notFound();
	const [first, second] = codes as [string, string];
	if (first === second) notFound();
	const [a, b] = await profilesOf(
		...([first, second].sort() as [string, string]),
	);
	// Only like can be compared with like: their figures rank them apart.
	if (!a || !b || a.geography !== b.geography) notFound();
	const path = compareHref(a.code, b.code);
	if (`/places/compare/${raw}` !== path) permanentRedirect(path);
	return { a, b, path };
}

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { a, b, path } = await resolvePair(params);
	return pageMetadata({
		subject: `${a.name} vs ${b.name} (${a.code} vs ${b.code}): ${titleCase(geographyName(a.geography, true))} Compared`,
		description: `${a.name} and ${b.name} compared side by side: population, area, density and key figures, with where each ranks among every ${geographyName(a.geography).toLowerCase()}.`,
		path,
	});
}

export default async function ComparePage({ params }: { params: Params }) {
	const { a, b } = await resolvePair(params);
	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<ComparePlacesPage a={a} b={b} />
				</Sheet>
			</main>
		</div>
	);
}
