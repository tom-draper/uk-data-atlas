import Link from "next/link";
import { homeColumn } from "@/components/home/Section";
import { ATLAS_MAPS } from "@/lib/atlas/pages";
import { loadCatalogue } from "@/lib/docs/catalogue";
import { loadPlaceIndex } from "@/lib/places/load";
import { boundaryEntries, datasetEntries } from "@/lib/reference/entries";

/** Where the figures come from, and how much there is. */
export async function Sources() {
	const [catalogue, places] = await Promise.all([
		loadCatalogue(),
		loadPlaceIndex(),
	]);
	const current = [...places.areas, ...places.named].filter(
		([, , , , , lastYear]) => lastYear === null,
	);
	const counts = [
		[datasetEntries(catalogue).length, "datasets"],
		[ATLAS_MAPS.length, "interactive maps"],
		[current.length, "places with a page"],
		[
			boundaryEntries(catalogue).filter(({ releases }) => releases > 0)
				.length,
			"kinds of area",
		],
	] as const;
	return (
		<section className="border-t border-slate-900/[0.08] bg-page-deep py-14 sm:py-20">
			<div
				className={`${homeColumn} grid items-center gap-x-16 gap-y-10 lg:grid-cols-2`}
			>
				<div>
					<h2 className="text-[28px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[34px]">
						Official figures you can check
					</h2>
					<p className="mt-3 max-w-[520px] text-[16px] leading-relaxed text-slate-600">
						The data comes from public bodies such as the Office for
						National Statistics. See who publishes each dataset,
						which years it covers and how to download it.
					</p>
					<Link
						href="/data"
						className="mt-6 inline-flex items-center rounded-md border border-white/80 bg-white/55 dark:border-slate-900/10 px-4 py-2.5 text-[14px] font-medium text-slate-800 transition-colors hover:bg-white/85"
					>
						Browse the data
					</Link>
				</div>
				<dl className="grid grid-cols-2 gap-3 sm:gap-4">
					{counts.map(([count, label]) => (
						<div
							key={label}
							className="flex flex-col-reverse justify-end rounded-xl border border-white/80 bg-white/55 dark:border-slate-900/10 p-4 sm:p-6"
						>
							<dt className="mt-1.5 text-[14.5px] text-slate-600">
								{label}
							</dt>
							<dd className="text-[30px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums sm:text-[42px]">
								{count.toLocaleString("en-GB")}
							</dd>
						</div>
					))}
				</dl>
			</div>
		</section>
	);
}
