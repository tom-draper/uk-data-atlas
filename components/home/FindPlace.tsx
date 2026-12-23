import Link from "next/link";
import { Section } from "@/components/home/Section";
import PlaceSearch from "@/components/places/PlaceSearch";

const EXAMPLES = [
	["Leeds", "leeds"],
	["Cardiff", "cardiff"],
	["Edinburgh", "edinburgh"],
	["Belfast", "belfast"],
	["Cornwall", "cornwall"],
] as const;

export function FindPlace() {
	return (
		<Section
			title="Look up where you live"
			about="Population, pay, house prices, elections and more, and how your area ranks against the rest of the UK."
			more={{ label: "Browse all places", href: "/places" }}
		>
			<div className="mt-7 max-w-[640px]">
				<PlaceSearch />
			</div>
			<p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] text-slate-500">
				Try
				{EXAMPLES.map(([name, id]) => (
					<Link
						key={id}
						href={`/places/${id}`}
						className="text-slate-900 link-underline"
					>
						{name}
					</Link>
				))}
			</p>
		</Section>
	);
}
