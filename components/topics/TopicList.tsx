import Link from "next/link";
import { LINKED_TOPICS } from "@/lib/topics/topicLinks";

/** Every topic by group, with the measures in each where asked for. */
export function TopicList({ measures = false }: { measures?: boolean }) {
	return (
		<>
			{LINKED_TOPICS.map(({ label, about, topics }) => (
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
					<ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 md:grid-cols-3">
						{topics.map((topic) => {
							// A topic's own page need not be listed under it.
							const others = topic.measures.filter(
								({ href }) => href !== topic.href,
							);
							return (
								<li key={topic.href}>
									<div className="relative">
										<Link
											href={topic.href}
											className="text-[15.5px] font-semibold text-slate-900 after:absolute after:inset-0 hover:underline"
										>
											{topic.label}
										</Link>
										<p className="mt-0.5 text-[13.5px] leading-snug text-slate-500">
											{topic.about}
										</p>
									</div>
									{measures && others.length > 0 && (
										<ul className="mt-2 space-y-1 text-[14px] text-slate-600">
											{others.map(({ label, href }) => (
												<li key={href}>
													<Link
														href={href}
														prefetch={false}
														className="hover:text-slate-900 hover:underline"
													>
														{label}
													</Link>
												</li>
											))}
										</ul>
									)}
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</>
	);
}
