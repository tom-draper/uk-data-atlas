import Link from "next/link";
import { Section } from "@/components/home/Section";
import { SUBJECT_GROUPS } from "@/lib/topics/subjects";

export function Topics() {
	return (
		<Section
			title="Explore by topic"
			about="Choose a topic to see how every area compares."
			more={{ label: "Browse all maps", href: "/maps" }}
			shaded
		>
			<div className="mt-9">
				{SUBJECT_GROUPS.map(({ label, about, subjects }) => (
					<div
						key={label}
						className="grid gap-x-12 gap-y-5 border-t border-slate-900/15 py-7 lg:grid-cols-[250px_minmax(0,1fr)]"
					>
						<div>
							<h3 className="text-[20px] font-semibold tracking-tight text-slate-900">
								{label}
							</h3>
							<p className="mt-1 text-[14px] leading-relaxed text-slate-500">
								{about}
							</p>
						</div>
						<ul className="grid grid-cols-2 gap-x-6 gap-y-5 sm:gap-x-8 md:grid-cols-3">
							{subjects.map((subject) => (
								<li key={subject.href} className="relative">
									<Link
										href={subject.href}
										className="text-[15.5px] font-semibold text-slate-900 after:absolute after:inset-0 hover:underline"
									>
										{subject.label}
									</Link>
									<p className="mt-0.5 text-[13.5px] leading-snug text-slate-500">
										{subject.about}
									</p>
								</li>
							))}
						</ul>
					</div>
				))}
			</div>
		</Section>
	);
}
