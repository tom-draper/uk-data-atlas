import type { ReactNode } from "react";
import {
	PAY_AGE_GROUPS,
	PAY_PERCENTILES,
	payPlace,
	payPoints,
	STANDING_SOURCES,
	TAXPAYER_POINTS,
	taxpayerPlace,
	typicalPay,
	wealthShares,
	type PayAgeGroup,
	type Place,
} from "@uk-data-atlas/datasets/standing";
import { pounds, spokenAges } from "@/lib/standing/words";
import { GLASS } from "./style";

const SALARIES = [
	25_000, 30_000, 40_000, 50_000, 60_000, 80_000, 100_000, 150_000,
];
/** The places in the pay table. More are published than fit on a phone. */
const SHOWN = [10, 25, 50, 75, 90];
/** The salary people most often feel is ordinary. */
const ASKED = 80_000;

const payAtPercentile = (percentile: number, group?: PayAgeGroup) =>
	pounds(payPoints("fullTime", group)[PAY_PERCENTILES.indexOf(percentile)]!);

const among = ({ from, to, estimate }: Place, who: string) =>
	estimate !== undefined
		? `more than ${estimate} in 100 ${who} earn`
		: from === 0
			? `in the lowest-paid ${to}% for ${who}`
			: `in the top ${100 - from}% for ${who}`;

/** The share of a group earning less than a salary. */
const below = ({ from, to, estimate }: Place) =>
	estimate !== undefined
		? `${estimate}%`
		: from === 0
			? `Under ${to}%`
			: `Over ${from}%`;

const millionaires = (shares: readonly number[]) => shares.at(-1)!;

const { pay, taxpayers, wealth } = STANDING_SOURCES;

const QUESTIONS = [
	{
		question: `Is ${pounds(ASKED)} a good salary in the UK?`,
		answer: `It is ${among(payPlace(ASKED, "fullTime"), "full-time employees")}. For those aged 40 to 49, whose pay is highest, it is ${among(payPlace(ASKED, "fullTime", "40-49"), "of them")}. Of everyone who pays income tax, it is in the top ${100 - taxpayerPlace(ASKED).from}%.`,
	},
	{
		question: "What is the average salary in the UK?",
		answer: `The typical full-time employee earns ${pounds(typicalPay("fullTime"))} a year before tax. Counting part-time employees too, it is ${pounds(typicalPay("all"))}. Half earn more than this and half earn less.`,
	},
	{
		question: "What salary puts you in the top 10%?",
		answer: `${payAtPercentile(90)} or more among full-time employees. The top 25% starts at ${payAtPercentile(75)}.`,
	},
	{
		question: "What is a good salary in your 30s?",
		answer: `The typical full-time employee aged 30 to 39 earns ${payAtPercentile(50, "30-39")}. ${payAtPercentile(75, "30-39")} is more than three quarters of them earn, and ${payAtPercentile(90, "30-39")} is the top 10%.`,
	},
	{
		question: "What income puts you in the top 1%?",
		answer: `${pounds(TAXPAYER_POINTS.at(-1)!)} or more a year before tax, among people who pay income tax, in the tax year 2023 to 2024.`,
	},
	{
		question: "How many people live in millionaire households?",
		answer: `${millionaires(wealthShares())} in 100 people in Great Britain, and ${millionaires(wealthShares("65+"))} in 100 of those aged 65 and over, counting homes, pensions, savings and belongings, minus debts.`,
	},
];

function Figures({
	title,
	caption,
	columns,
	rows,
}: {
	title: string;
	caption: string;
	columns: string[];
	rows: string[][];
}) {
	return (
		<section className={`min-w-0 rounded-2xl p-4 sm:p-6 ${GLASS}`}>
			<h2 className="text-[19px] leading-snug font-semibold tracking-tight text-slate-900">
				{title}
			</h2>
			<div className="mt-4 overflow-x-auto">
				<table className="w-full text-right text-[14px] text-slate-700 tabular-nums [&_td]:py-2 [&_td]:pl-4 [&_th]:py-2 [&_th]:pl-4 [&_tr>:first-child]:pl-0 [&_tr>:first-child]:text-left">
					<caption className="caption-bottom pt-3 text-left text-[13px] text-slate-500">
						{caption}
					</caption>
					<thead className="align-bottom text-[13px] text-slate-500">
						<tr>
							{columns.map((column) => (
								<th
									key={column}
									scope="col"
									className="font-normal"
								>
									{column}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map(([name, ...values]) => (
							<tr
								key={name}
								className="border-t border-slate-900/8"
							>
								<th
									scope="row"
									className="font-medium whitespace-nowrap text-slate-900"
								>
									{name}
								</th>
								{values.map((value, index) => (
									<td key={columns[index + 1]}>{value}</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

const payRow = (name: string, group?: PayAgeGroup) => [
	name,
	...SHOWN.map((percentile) => payAtPercentile(percentile, group)),
];

const Source = ({ href, children }: { href: string; children: ReactNode }) => (
	<a href={href} className="link-underline">
		{children}
	</a>
);

/** The same figures in words and tables, for anyone who came to read them. */
export default function Answers() {
	return (
		<div className="mt-14">
			<dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
				{QUESTIONS.map(({ question, answer }) => (
					<div key={question}>
						<dt className="text-[16px] font-semibold tracking-tight text-slate-900">
							{question}
						</dt>
						<dd className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
							{answer}
						</dd>
					</div>
				))}
			</dl>
			<div className="mt-10 grid gap-4 lg:grid-cols-2">
				<Figures
					title="Full-time pay by age"
					caption={`Yearly pay before tax. ${pay.period}.`}
					columns={[
						"Age",
						...SHOWN.map((percentile) =>
							percentile === 50
								? "Typical"
								: percentile < 50
									? `Lowest ${percentile}%`
									: `Top ${100 - percentile}%`,
						),
					]}
					rows={[
						payRow("All ages"),
						...PAY_AGE_GROUPS.map((group) =>
							payRow(spokenAges(group), group),
						),
					]}
				/>
				<Figures
					title="How many earn less"
					caption={`The share of each group earning less than each salary. Income tax payers, ${taxpayers.period.toLowerCase()}.`}
					columns={[
						"Salary",
						"Full-time employees",
						"All employees",
						"Income tax payers",
					]}
					rows={SALARIES.map((salary) => [
						pounds(salary),
						below(payPlace(salary, "fullTime")),
						below(payPlace(salary, "all")),
						`${taxpayerPlace(salary).from}%`,
					])}
				/>
			</div>
			<p className="mt-8 max-w-[860px] text-[13px] leading-relaxed text-slate-500">
				Pay is for UK employees in the same job for more than a year, in
				the year to April 2026, provisional (
				<Source href={pay.url}>ONS</Source>). Taxpayers&apos; income is
				for 2023 to 2024 (<Source href={taxpayers.url}>HMRC</Source>).
				Wealth is for Great Britain, April 2020 to March 2022 (
				<Source href={wealth.url}>ONS</Source>). Places between
				published figures are estimates.
			</p>
		</div>
	);
}
