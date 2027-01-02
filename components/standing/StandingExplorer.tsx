"use client";

import { useId, useState } from "react";
import { Check, Link2 } from "lucide-react";
import {
	payAgeGroup,
	payPlace,
	typicalPay,
	WORKERS,
	YOUNGEST,
	type Workers,
} from "@uk-data-atlas/datasets/standing";
import {
	MOST_PAY,
	OLDEST_SHOWN,
	sharePath,
	STANDING_PATH,
	type View,
} from "@/lib/standing/view";
import {
	ageHeadline,
	guessVerdict,
	payHeadline,
	pounds,
	taxpayerShare,
	workersName,
} from "@/lib/standing/words";
import AgeRows from "./AgeRows";
import PayCurve from "./PayCurve";
import Slider from "./Slider";
import WealthCard from "./WealthCard";
import { GLASS, GUESS_COLOUR, YOU_COLOUR } from "./style";

const PAY_ON_SLIDER = { min: 10_000, max: 150_000, step: 500 };
const WORKER_LABELS: Record<Workers, string> = {
	fullTime: "Full-time",
	all: "All employees",
};

const PILL =
	"inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/10 bg-white/60 px-3.5 py-1.5 text-[13.5px] text-slate-700 transition-colors hover:border-slate-900/25";
const LABEL = "block text-[13px] text-slate-600";
const FIGURE =
	"flex items-baseline text-[28px] leading-snug font-semibold tracking-tight text-slate-900 tabular-nums";

function Controls({
	view,
	onChange,
}: {
	view: View;
	onChange: (change: Partial<View>) => void;
}) {
	const id = useId();
	// What is being typed, which may be empty or end in a comma.
	const [typed, setTyped] = useState<string>();
	return (
		<div
			className={`grid gap-x-8 gap-y-5 rounded-2xl p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-[1fr_1fr_auto] lg:items-end ${GLASS}`}
		>
			<div>
				<label htmlFor={`${id}age`} className={LABEL}>
					Your age
				</label>
				<p className={FIGURE}>{view.age}</p>
				<Slider
					id={`${id}age`}
					colour={YOU_COLOUR}
					min={YOUNGEST}
					max={OLDEST_SHOWN}
					value={view.age}
					onChange={(age) => onChange({ age })}
				/>
			</div>
			<div>
				<label htmlFor={`${id}pay`} className={LABEL}>
					Your pay before tax, a year
				</label>
				<div className={FIGURE}>
					£
					<input
						id={`${id}pay`}
						inputMode="numeric"
						autoComplete="off"
						value={typed ?? view.pay.toLocaleString("en-GB")}
						onChange={({ target }) => {
							setTyped(target.value);
							const pay = Number(target.value.replace(/\D/g, ""));
							if (pay > 0 && pay <= MOST_PAY) onChange({ pay });
						}}
						onBlur={() => setTyped(undefined)}
						className="w-full min-w-0 rounded bg-transparent outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#257de0]"
					/>
				</div>
				<Slider
					aria-label="Pay slider"
					colour={YOU_COLOUR}
					{...PAY_ON_SLIDER}
					value={view.pay}
					onChange={(pay) => onChange({ pay })}
				/>
			</div>
			<div
				role="group"
				aria-label="Compare with"
				className="flex justify-self-start rounded-full border border-slate-900/10 bg-white/50 p-[3px] text-[13.5px]"
			>
				{WORKERS.map((workers) => (
					<button
						key={workers}
						type="button"
						aria-pressed={workers === view.workers}
						onClick={() => onChange({ workers })}
						className="cursor-pointer rounded-full px-3.5 py-1.5 whitespace-nowrap text-slate-600 transition-colors hover:text-slate-900 aria-pressed:bg-[#257de0]/14 aria-pressed:font-medium aria-pressed:text-slate-900"
					>
						{WORKER_LABELS[workers]}
					</button>
				))}
			</div>
		</div>
	);
}

function GuessCard({
	view,
	onGuess,
}: {
	view: View;
	onGuess: (guess: number) => void;
}) {
	const [guess, setGuess] = useState(50);
	return (
		<section
			className={`mt-4 rounded-2xl px-4 py-10 text-center sm:px-6 sm:py-12 ${GLASS}`}
		>
			<h2 className="text-[21px] leading-snug font-semibold tracking-tight text-balance text-slate-900">
				Before you look, where do you think that puts you?
			</h2>
			<p className="mt-2 text-[15px] text-slate-600">
				Among all UK {workersName(view.workers)}, on {pounds(view.pay)}{" "}
				a year.
			</p>
			<div className="mx-auto mt-7 max-w-[480px]">
				<Slider
					aria-label="Your guess"
					aria-valuetext={`Higher paid than ${guess} in 100`}
					colour={GUESS_COLOUR}
					min={1}
					max={99}
					value={guess}
					onChange={setGuess}
				/>
				<div className="mt-1 flex justify-between text-[13px] text-slate-500">
					<span>Lowest paid</span>
					<span>Highest paid</span>
				</div>
			</div>
			<button
				type="button"
				onClick={() => onGuess(guess)}
				className="mt-6 cursor-pointer rounded-full bg-[#1f6fca] px-6 py-2.5 text-[15px] font-medium text-[#fff] transition-colors hover:bg-[#1a60b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#257de0]"
			>
				Show me
			</button>
		</section>
	);
}

/** Copies an address that opens on this answer. The page's own never does. */
function ShareButton({ view }: { view: View }) {
	const [copied, setCopied] = useState<string>();
	const path = sharePath(view);
	const share = async () => {
		try {
			await navigator.clipboard.writeText(
				new URL(path, window.location.href).href,
			);
		} catch {
			// Copying can be refused, and the address bar can be copied by hand.
			window.history.replaceState(null, "", path);
		}
		setCopied(path);
	};
	const done = copied === path;
	return (
		<button type="button" onClick={share} className={PILL}>
			{done ? (
				<Check aria-hidden className="size-3.5" />
			) : (
				<Link2 aria-hidden className="size-3.5" />
			)}
			<span aria-live="polite">{done ? "Link copied" : "Share"}</span>
		</button>
	);
}

/** The reader's place, shown once they have guessed it or followed a link. */
export default function StandingExplorer({
	initial,
	answered,
}: {
	initial: View;
	answered: boolean;
}) {
	const [view, setView] = useState(initial);
	const [asking, setAsking] = useState(!answered);
	const [guess, setGuess] = useState<number>();
	const { age, pay, workers, wealth } = view;

	const change = (changes: Partial<View>) => {
		setView({ ...view, ...changes });
		// A shared address no longer says what the page shows.
		if (window.location.search)
			window.history.replaceState(null, "", STANDING_PATH);
	};

	const taxpayers = taxpayerShare(pay);
	return (
		<div>
			<Controls view={view} onChange={change} />
			{asking ? (
				<GuessCard
					view={view}
					onGuess={(guess) => {
						setGuess(guess);
						setAsking(false);
					}}
				/>
			) : (
				<>
					<section className={`mt-4 rounded-2xl p-4 sm:p-6 ${GLASS}`}>
						<div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start sm:gap-8">
							<div aria-live="polite">
								<h2 className="text-[21px] leading-snug font-semibold tracking-tight text-balance text-slate-900">
									{payHeadline(view)}
								</h2>
								{guess !== undefined && (
									<p className="mt-1 text-[14px] text-slate-500">
										{guessVerdict(
											guess,
											payPlace(pay, workers),
										)}
									</p>
								)}
							</div>
							<div className="flex gap-2">
								{guess !== undefined && (
									<button
										type="button"
										onClick={() => setAsking(true)}
										className={PILL}
									>
										Guess again
									</button>
								)}
								<ShareButton view={view} />
							</div>
						</div>
						<PayCurve pay={pay} workers={workers} guess={guess} />
						{taxpayers && (
							<p className="mt-4 text-[14px] leading-relaxed text-slate-600">
								Among everyone who pays income tax, pensioners
								and the self-employed included, that was{" "}
								{taxpayers} in 2023 to 2024.
							</p>
						)}
					</section>
					<section className={`mt-4 rounded-2xl p-4 sm:p-6 ${GLASS}`}>
						<h2 className="text-[19px] leading-snug font-semibold tracking-tight text-balance text-slate-900">
							{ageHeadline(view)}
						</h2>
						<p className="mt-1 text-[13.5px] text-slate-500">
							Typical pay at your age is{" "}
							{pounds(typicalPay(workers, payAgeGroup(age)))}.
						</p>
						<AgeRows view={view} onAge={(age) => change({ age })} />
					</section>
					<WealthCard
						age={age}
						wealth={wealth}
						onWealth={(wealth) => change({ wealth })}
					/>
				</>
			)}
		</div>
	);
}
