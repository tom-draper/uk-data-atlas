import Link from "next/link";
import type { ReactNode } from "react";

/** The width every homepage section and the footer share. */
export const homeColumn = "mx-auto w-full max-w-[1240px] px-6";

/** One full-width band of the homepage, with its title and a way to see more. */
export function Section({
	title,
	about,
	more,
	shaded = false,
	children,
}: {
	title: string;
	about?: string;
	more?: { label: string; href: string };
	shaded?: boolean;
	children: ReactNode;
}) {
	return (
		<section
			aria-label={title}
			className={`border-t border-slate-900/[0.08] py-14 sm:py-20 ${shaded ? "bg-page-deep" : "bg-page"}`}
		>
			<div className={homeColumn}>
				<div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
					<h2 className="text-[28px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[34px]">
						{title}
					</h2>
					{more && (
						<Link
							href={more.href}
							className="text-[14.5px] font-medium text-slate-900 link-underline"
						>
							{more.label}
						</Link>
					)}
				</div>
				{about && (
					<p className="mt-3 max-w-[640px] text-[16px] leading-relaxed text-slate-600">
						{about}
					</p>
				)}
				{children}
			</div>
		</section>
	);
}
