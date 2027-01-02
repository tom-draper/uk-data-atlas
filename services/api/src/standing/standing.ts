import {
	payAgeGroup,
	payPlace,
	STANDING_SOURCES,
	taxpayerPlace,
	typicalPay,
	wealthAgeGroup,
	wealthPlace,
	type PayAgeGroup,
	type Place,
	type WealthAgeGroup,
	type Workers,
} from "@uk-data-atlas/datasets/standing";

export interface StandingQuestion {
	age?: number;
	pay?: number;
	wealth?: number;
	employees: Workers;
}

const spokenAges = (group: string) =>
	group.replace("-", " to ").replace("+", " and over");

/** A place as a sentence that can be repeated as it stands. */
const describe = (
	{ from, to, estimate }: Place,
	who: string,
	{ less, lowest, highest }: Record<"less" | "lowest" | "highest", string>,
) => {
	if (from === 0) return `In the ${lowest} ${to}% of ${who}.`;
	if (to === 100) return `In the ${highest} ${100 - from}% of ${who}.`;
	return estimate === undefined
		? `Between ${from} and ${to} in 100 ${who} ${less}.`
		: `About ${estimate} in 100 ${who} ${less}.`;
};

const PAY = {
	less: "are paid less",
	lowest: "lowest-paid",
	highest: "highest-paid",
};
const WEALTH = {
	less: "live in less wealthy households",
	lowest: "least wealthy",
	highest: "wealthiest",
};

const taxpayersAmong = (income: number) => {
	const place = taxpayerPlace(income);
	const { from, to } = place;
	return {
		place,
		summary:
			from === 0
				? "Among the lowest 1% of incomes that pay income tax, or too low to pay it."
				: from > 50
					? `In the top ${100 - from}% of income tax payers.`
					: `Between ${from} and ${to} in 100 income tax payers have a lower income.`,
	};
};

const payAmong = (
	pay: number,
	workers: Workers,
	group: PayAgeGroup | "all",
) => {
	const who = workers === "all" ? "employees" : "full-time employees";
	const place = payPlace(pay, workers, group);
	return {
		ages: group,
		place,
		typicalPay: typicalPay(workers, group),
		summary: describe(
			place,
			group === "all" ? who : `${who} aged ${spokenAges(group)}`,
			PAY,
		),
	};
};

const wealthAmong = (wealth: number, group: WealthAgeGroup | "all") => {
	const place = wealthPlace(wealth, group);
	return {
		ages: group,
		place,
		summary: describe(
			place,
			group === "all" ? "people" : `people aged ${spokenAges(group)}`,
			WEALTH,
		),
	};
};

/** Where one person's pay and household wealth stand, and who says so. */
export const answerStanding = ({
	age,
	pay,
	wealth,
	employees,
}: StandingQuestion) => {
	const { pay: paid, taxpayers, wealth: wealthy } = STANDING_SOURCES;
	return {
		...(age === undefined ? {} : { age }),
		...(pay === undefined
			? {}
			: {
					pay: {
						amount: pay,
						employees,
						amongEmployees: payAmong(pay, employees, "all"),
						...(age === undefined
							? {}
							: {
									amongAge: payAmong(
										pay,
										employees,
										payAgeGroup(age),
									),
								}),
						amongTaxpayers: taxpayersAmong(pay),
					},
				}),
		...(wealth === undefined
			? {}
			: {
					wealth: {
						amount: wealth,
						amongEveryone: wealthAmong(wealth, "all"),
						...(age === undefined
							? {}
							: {
									amongAge: wealthAmong(
										wealth,
										wealthAgeGroup(age),
									),
								}),
					},
				}),
		sources: {
			...(pay === undefined ? {} : { pay: paid, taxpayers }),
			...(wealth === undefined ? {} : { wealth: wealthy }),
		},
		note: "`place` is how many people in 100 are below, between `from` and `to`. `estimate` is read between two published figures. Each source covers its own period and group of people.",
	};
};
