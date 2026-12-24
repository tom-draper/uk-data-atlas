/** The corner of the Union Flag from the site's logo, cut from clear glass. */
export default function GlassFlag({ className = "" }: { className?: string }) {
	return (
		<span
			aria-hidden="true"
			className={`relative block overflow-hidden rounded-md shadow-[0_1px_2px_rgb(15_23_42/0.05),0_6px_16px_-6px_rgb(15_23_42/0.16)] ${className}`}
		>
			<svg
				viewBox="0 0 500 300"
				preserveAspectRatio="xMidYMid slice"
				className="block size-full"
			>
				<g className="fill-slate-900/[0.13] dark:fill-slate-900/[0.05]">
					<path d="M100 0H383L100 170Z" />
					<path d="M500 70V200H283Z" />
				</g>
				<path
					className="fill-white/85 dark:fill-slate-900/25"
					d="M60 0H100V170L383 0H500L167 200H244L500 46V70L283 200H500V240H60Z"
				/>
				<path
					className="fill-slate-900/[0.06] dark:fill-slate-900/[0.12]"
					d="M0 0H60V240H500V300H0ZM500 0V46L244 200H167Z"
				/>
			</svg>
			<span className="absolute inset-0 rounded-[inherit] border border-white/90 bg-linear-to-br from-white/60 via-white/10 to-transparent dark:border-slate-900/15 dark:from-slate-900/15 dark:via-transparent" />
		</span>
	);
}
