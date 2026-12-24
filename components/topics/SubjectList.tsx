import Link from "next/link";
import { SUBJECT_GROUPS } from "@/lib/topics/subjects";

/** Every topic the atlas covers, by group, each linked to its page. */
export function SubjectList() {
	return (
		<>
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
		</>
	);
}
