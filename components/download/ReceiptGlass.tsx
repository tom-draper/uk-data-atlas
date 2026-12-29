import type { CSSProperties, ReactNode } from "react";

/** Rounded teeth along the bottom edge, 16px apart. */
const SCALLOPS =
	"radial-gradient(circle at 50% calc(100% - 8px), #000 7.5px, #0000 8px) 50% 100% / 16px 100% repeat-x, linear-gradient(#000 0 0) top / 100% calc(100% - 8px) no-repeat";

const PANE: CSSProperties = { mask: SCALLOPS, WebkitMask: SCALLOPS };

/** Only the lower edge of the teeth, where the glass catches the light. */
const EDGE: CSSProperties = {
	mask: "radial-gradient(circle at 50% 0, #0000 6.5px, #000 7px 7.5px, #0000 8px) 50% 0 / 16px 8px repeat-x",
};

/** The site's flag, large and soft, to give the glass something to bend. */
function Flag() {
	return (
		<svg
			aria-hidden
			viewBox="0 0 500 300"
			preserveAspectRatio="xMidYMid slice"
			className="absolute -left-4 top-0 h-[500px] w-[calc(100%+32px)] sm:-left-12 sm:w-[calc(100%+96px)] [mask:radial-gradient(closest-side,#000_35%,#0000)]"
		>
			<g className="fill-sky-600/25 dark:fill-sky-600/20">
				<path d="M100 0H383L100 170Z" />
				<path d="M500 70V200H283Z" />
			</g>
			<path
				className="fill-emerald-600/20 dark:fill-emerald-600/15"
				d="M500 0V46L244 200H167Z"
			/>
		</svg>
	);
}

/** A slip of clear glass that slides out of a slot. A new `id` prints again. */
export default function ReceiptGlass({
	id,
	children,
}: {
	id: string;
	children: ReactNode;
}) {
	return (
		<div className="relative">
			<div className="relative z-10 h-2 rounded-full border border-white/90 bg-linear-to-b from-slate-900/15 to-slate-900/[0.06] shadow-[0_2px_6px_-1px_rgb(15_23_42/0.2)] dark:border-white/15 dark:from-slate-900/25 dark:to-slate-900/10" />
			{/* Hides the slip above the slot, and leaves its shadow whole. */}
			<div className="relative -mt-px px-3 pb-4 [clip-path:inset(0_-60px_-60px)]">
				<Flag />
				<div
					key={id}
					aria-live="polite"
					className="relative motion-safe:animate-[receipt-print_700ms_cubic-bezier(0.2,0.7,0.3,1)]"
				>
					<div
						aria-hidden
						className="absolute inset-0 bottom-2 rounded-b-lg shadow-[0_20px_50px_-8px_rgb(15_23_42/0.2),0_4px_14px_rgb(15_23_42/0.08)] dark:shadow-[0_20px_50px_-8px_rgb(0_0_0/0.6),0_4px_14px_rgb(0_0_0/0.35)]"
					/>
					<div
						aria-hidden
						style={PANE}
						className="absolute inset-0 bg-[linear-gradient(145deg,rgb(255_255_255/0.72),rgb(255_255_255/0.42)_40%,rgb(205_218_238/0.34))] shadow-[inset_1px_0_0_rgb(255_255_255/0.95),inset_-1px_0_0_rgb(255_255_255/0.7)] backdrop-blur-[14px] backdrop-saturate-[1.7] dark:bg-[linear-gradient(145deg,rgb(255_255_255/0.12),rgb(255_255_255/0.04)_35%,rgb(4_4_12/0.35))] dark:shadow-[inset_1px_0_0_rgb(255_255_255/0.2),inset_-1px_0_0_rgb(255_255_255/0.1)]"
					/>
					{/* Light falling across the top corner. */}
					<div
						aria-hidden
						className="absolute inset-0 bottom-2 bg-[linear-gradient(118deg,rgb(255_255_255/0.65),rgb(255_255_255/0.12)_24%,transparent_24.2%)] dark:bg-[linear-gradient(118deg,rgb(255_255_255/0.08),rgb(255_255_255/0.02)_24%,transparent_24.2%)]"
					/>
					<div
						aria-hidden
						style={EDGE}
						className="absolute inset-x-0 bottom-0 h-2 bg-white dark:bg-slate-900/30"
					/>
					<div className="relative">{children}</div>
				</div>
			</div>
			<style>{`@keyframes receipt-print{from{transform:translateY(-100%)}}`}</style>
		</div>
	);
}
