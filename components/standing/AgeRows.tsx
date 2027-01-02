import {
	PAY_AGE_GROUPS,
	PAY_PERCENTILES,
	payAgeGroup,
	payPlace,
	payPoints,
	typicalPay,
} from "@uk-data-atlas/datasets/standing";
import type { View } from "@/lib/standing/view";
import { pounds, shortPlace, writtenAges } from "@/lib/standing/words";
import { YOU_COLOUR } from "./style";

/** What the scale runs to, unless the reader earns more. */
const SCALE = 100_000;
const LONGEST_SCALE = 200_000;

const MIDDLE = "h-1.5 rounded-full bg-slate-900/15";
const TYPICAL = "w-[3px] rounded-sm bg-slate-500";

/** The same pay against each age group's. Picking a row takes its age. */
export default function AgeRows({
	view: { age, pay, workers },
	onAge,
}: {
	view: View;
	onAge: (age: number) => void;
}) {
	const own = payAgeGroup(age);
	const scale = Math.max(SCALE, Math.min(LONGEST_SCALE, pay * 1.03));
	const along = (amount: number) =>
		`${Math.min(100, (amount / scale) * 100)}%`;

	return (
		<>
			<div className="mt-4">
				{PAY_AGE_GROUPS.map((group) => {
					const points = payPoints(workers, group);
					const low = points[0]!;
					const high = points[PAY_PERCENTILES.length - 1]!;
					return (
						<button
							key={group}
							type="button"
							aria-pressed={group === own}
							aria-label={`Ages ${writtenAges(group)}: typical pay ${pounds(typicalPay(workers, group))}, you would be: ${shortPlace(payPlace(pay, workers, group))}`}
							onClick={() => onAge(Number.parseInt(group, 10))}
							className="grid h-10 w-full cursor-pointer grid-cols-[44px_1fr_82px] items-center gap-3 rounded-lg px-2 text-left text-[14px] text-slate-700 tabular-nums transition-colors hover:bg-slate-900/5 aria-pressed:bg-slate-900/5 aria-pressed:font-semibold aria-pressed:text-slate-900 sm:grid-cols-[64px_1fr_104px] sm:gap-4"
						>
							<span>{writtenAges(group)}</span>
							<span className="relative h-full" aria-hidden>
								<span
									className={`absolute top-1/2 -translate-y-1/2 ${MIDDLE}`}
									style={{
										left: along(low),
										width: along(high - low),
									}}
								/>
								<span
									className={`absolute top-1/2 h-3.5 -translate-1/2 ${TYPICAL}`}
									style={{
										left: along(typicalPay(workers, group)),
									}}
								/>
								<span
									className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-2 border-white"
									style={{
										left: along(pay),
										background: YOU_COLOUR,
									}}
								/>
							</span>
							<span className="text-right text-[13.5px]">
								{shortPlace(payPlace(pay, workers, group))}
							</span>
						</button>
					);
				})}
			</div>
			<div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-2 text-[12.5px] text-slate-500">
				<span className="flex items-center gap-2">
					<span className={`w-6 ${MIDDLE}`} />
					Middle 80%
				</span>
				<span className="flex items-center gap-2">
					<span className={`h-3.5 ${TYPICAL}`} />
					Typical pay
				</span>
				<span className="flex items-center gap-2">
					<span
						className="size-2.5 rounded-full"
						style={{ background: YOU_COLOUR }}
					/>
					You
				</span>
			</div>
		</>
	);
}
