import {
	WEALTH_FLOORS,
	wealthAgeGroup,
	wealthBand,
	wealthShares,
} from "@uk-data-atlas/datasets/standing";
import { pointOfWealth, wealthAtPoint } from "@/lib/standing/view";
import { pounds, spokenAges, wealthHeadline } from "@/lib/standing/words";
import Slider from "./Slider";
import { GLASS, GUESS_COLOUR, YOU_COLOUR } from "./style";

const BAR_HEIGHT = 120;
/** A sum inside each band, for picking the band itself. */
const INSIDE = [10_000, 50_000, 140_000, 250_000, 400_000, 750_000, 1_500_000];
const MOST_ON_SLIDER = wealthAtPoint(100);

const short = (amount: number) =>
	amount >= 1_000_000 ? `£${amount / 1_000_000}m` : `£${amount / 1000}k`;

const BANDS = WEALTH_FLOORS.map((floor, index) => {
	const next = WEALTH_FLOORS[index + 1];
	if (next === undefined) return `${short(floor)} or more`;
	return floor === 0
		? `Under ${short(next)}`
		: `${short(floor)} to ${short(next)}`;
});

/** A household's wealth among people the reader's age. */
export default function WealthCard({
	age,
	wealth,
	onWealth,
}: {
	age: number;
	wealth?: number;
	onWealth: (wealth: number) => void;
}) {
	const group = wealthAgeGroup(age);
	const shares = wealthShares(group);
	const most = Math.max(...shares);
	const own = wealth === undefined ? undefined : wealthBand(wealth);

	return (
		<section className={`mt-4 rounded-2xl p-4 sm:p-6 ${GLASS}`}>
			<h2 className="text-[19px] leading-snug font-semibold tracking-tight text-balance text-slate-900">
				{wealth === undefined
					? "And your household's wealth?"
					: wealthHeadline(wealth, age)}
			</h2>
			<p className="mt-1 text-[13.5px] text-slate-500">
				People aged {spokenAges(group)}, by the wealth of the household
				they live in.
			</p>
			<div className="mt-5">
				<label
					htmlFor="wealth"
					className="block text-[13px] text-slate-600"
				>
					Your household&apos;s home, pensions, savings and
					belongings, minus debts
				</label>
				<p className="mt-0.5 text-[26px] leading-snug font-semibold tracking-tight text-slate-900 tabular-nums">
					{wealth === undefined
						? "Not set"
						: `${pounds(wealth)}${wealth >= MOST_ON_SLIDER ? " or more" : ""}`}
				</p>
				<Slider
					id="wealth"
					colour={wealth === undefined ? GUESS_COLOUR : YOU_COLOUR}
					min={0}
					max={100}
					step={0.5}
					value={wealth === undefined ? 50 : pointOfWealth(wealth)}
					aria-valuetext={
						wealth === undefined ? "Not given" : pounds(wealth)
					}
					onChange={(point) => onWealth(wealthAtPoint(point))}
				/>
			</div>
			<ol className="mt-6 grid grid-cols-7 items-end gap-1.5 text-center text-slate-500 sm:gap-2.5">
				{shares.map((share, band) => (
					<li key={BANDS[band]}>
						<button
							type="button"
							aria-pressed={band === own}
							onClick={() => onWealth(INSIDE[band]!)}
							className="group block w-full cursor-pointer aria-pressed:font-semibold aria-pressed:text-slate-900"
						>
							<span className="text-[13px] tabular-nums">
								{share}%
							</span>
							<span
								className={`mt-1 block rounded-t-[4px] transition-colors ${band === own ? "" : "bg-slate-900/15 group-hover:bg-slate-900/25"}`}
								style={{
									height: Math.round(
										(share / most) * BAR_HEIGHT,
									),
									background:
										band === own ? YOU_COLOUR : undefined,
								}}
							/>
							<span className="mt-1.5 block h-10 text-[10.5px] leading-tight sm:h-auto sm:text-[12.5px]">
								{BANDS[band]}
							</span>
						</button>
					</li>
				))}
			</ol>
		</section>
	);
}
