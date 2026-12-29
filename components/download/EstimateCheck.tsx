import ShowSql from "@/components/download/ShowSql";
import { paperCard } from "@/lib/docs/theme";
import { ESTIMATE_TEST } from "@/lib/download/examples";

const [compared, half, most, furthest] = ESTIMATE_TEST.rows[0].map(Number);

/** How far out the furthest estimate is drawn. */
const REACH = 96;
const radius = (percent: number) => (REACH * percent) / furthest;

/** Rounded up, so "within" stays true of the figure shown. */
const roundedUp = (percent: number) =>
	(Math.ceil(percent * 10) / 10).toFixed(1);

const RINGS = [
	{ within: half, label: "Half of them", tone: "fill-emerald-600" },
	{ within: most, label: "19 in 20", tone: "fill-emerald-600/30" },
	{ within: furthest, label: "Every one", tone: "fill-slate-900/[0.06]" },
];

/** How near estimated populations land to the published ones, as a target. */
export default function EstimateCheck() {
	return (
		<section aria-labelledby="estimates" className="mt-10">
			<div
				className="grid items-center gap-x-10 gap-y-6 rounded-lg p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-7"
				style={paperCard}
			>
				<svg
					aria-hidden
					viewBox="-100 -100 200 200"
					className="mx-auto h-[190px] w-[190px]"
				>
					{[...RINGS].reverse().map(({ within, tone }) => (
						<circle
							key={within}
							r={radius(within)}
							className={`${tone} stroke-slate-900/15`}
						/>
					))}
					<path
						d="M-100 0H-34M34 0H100M0 -100V-34M0 34V100"
						className="stroke-slate-900/20"
					/>
				</svg>
				<div className="min-w-0">
					<h3
						id="estimates"
						className="text-[19px] font-semibold tracking-tight text-slate-900"
					>
						Estimates checked against known answers
					</h3>
					<p className="mt-2 max-w-[560px] text-[15px] leading-[1.6] text-slate-600">
						We moved ward populations onto constituencies, then
						compared {compared} of them with the published counts.
						The centre is a perfect match.
					</p>
					<dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4">
						{RINGS.map(({ within, label, tone }) => (
							<div key={label} className="flex flex-col-reverse">
								<dt className="mt-1.5 flex items-center gap-1.5 text-[13px] text-slate-600">
									<svg
										aria-hidden
										viewBox="0 0 10 10"
										className="h-2.5 w-2.5"
									>
										<circle
											cx={5}
											cy={5}
											r={4.5}
											className={`${tone} stroke-slate-900/20`}
										/>
									</svg>
									{label}
								</dt>
								<dd className="text-[24px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
									<span className="text-[14px] font-medium text-slate-500">
										within{" "}
									</span>
									{roundedUp(within)}%
								</dd>
							</div>
						))}
					</dl>
				</div>
			</div>
			<ShowSql sql={ESTIMATE_TEST.sql} />
		</section>
	);
}
