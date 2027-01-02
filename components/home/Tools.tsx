import Link from "next/link";
import { Card } from "@/components/docs/Page";
import { Section } from "@/components/home/Section";

const TOOLS = [
	{
		title: "The interactive map",
		about: "Switch between datasets and years, and point at any area for its figures.",
		href: "/atlas",
	},
	{
		title: "Compare places",
		about: "Put two councils, constituencies or wards side by side.",
		href: "/places/compare",
	},
	{
		title: "Relationships",
		about: "Plot one measure against another to see which move together.",
		href: "/relationships",
	},
	{
		title: "Where do you stand?",
		about: "See how your pay and your household's wealth compare with everyone else's.",
		href: "/where-do-you-stand",
	},
	{
		title: "Fix your data",
		about: "Drop in a spreadsheet of places or postcodes to correct names and codes and add the areas they are in.",
		href: "/fix",
	},
	{
		title: "API for developers",
		about: "Look up places, postcodes and figures from your own code.",
		href: "/docs/v1",
	},
];

export function Tools() {
	return (
		<Section title="Do more with the data">
			<div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{TOOLS.map(({ title, about, href }) => (
					<Card
						key={href}
						className="relative p-6 transition-shadow hover:shadow-md"
					>
						<h3 className="text-[19px] font-semibold tracking-tight text-slate-900">
							<Link
								href={href}
								className="after:absolute after:inset-0"
							>
								{title}
							</Link>
						</h3>
						<p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
							{about}
						</p>
					</Card>
				))}
			</div>
		</Section>
	);
}
