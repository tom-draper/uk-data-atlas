import {
	payAgeGroup,
	payPlace,
	taxpayerPlace,
	wealthAgeGroup,
	wealthPlace,
	type Place,
	type Workers,
} from "@uk-data-atlas/datasets/standing";
import type { View } from "./view";

export const pounds = (value: number) =>
	`£${Math.round(value).toLocaleString("en-GB")}`;

/** "40-49" as "40 to 49", and "60+" as "60 and over". */
export const spokenAges = (group: string) =>
	group.replace("-", " to ").replace("+", " and over");

/** "40-49" with the dash a range is set with. */
export const writtenAges = (group: string) => group.replace("-", "–");

export const workersName = (workers: Workers) =>
	workers === "all" ? "employees" : "full-time employees";

/** What a place in some published pay says about the person holding it. */
function payPhrase({ from, to, estimate }: Place, who: string) {
	if (estimate !== undefined)
		return `you earn more than ${estimate} in 100 ${who}`;
	return from === 0
		? `you're in the lowest-paid ${to}% of ${who}`
		: `you're in the top ${100 - from}% of ${who}`;
}

const sentence = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}.`;

export const payHeadline = ({ pay, workers }: View) =>
	`On ${pounds(pay)}, ${payPhrase(payPlace(pay, workers), workersName(workers))}.`;

export function ageHeadline({ age, pay, workers }: View) {
	const group = payAgeGroup(age);
	return sentence(
		payPhrase(
			payPlace(pay, workers, group),
			`${workersName(workers)} aged ${spokenAges(group)}`,
		),
	);
}

/** A place in a few words, for a row: "Above 84%". */
export function shortPlace({ from, to, estimate }: Place) {
	if (estimate !== undefined) return `Above ${estimate}%`;
	return from === 0 ? `Lowest ${to}%` : `Top ${100 - from}%`;
}

/** Where pay stands among taxpayers, unless it is below all but a few. */
export function taxpayerShare(pay: number): string | undefined {
	const { from } = taxpayerPlace(pay);
	if (from === 0) return undefined;
	return from > 50 ? `the top ${100 - from}%` : `more than ${from} in 100`;
}

export function wealthHeadline(wealth: number, age: number) {
	const { from, to } = wealthPlace(wealth, wealthAgeGroup(age));
	if (from === 0)
		return `Your household is in the least wealthy ${to}% for your age.`;
	if (to === 100)
		return `Your household is in the wealthiest ${100 - from}% for your age.`;
	return `${from} to ${to} in 100 people your age live in less wealthy households.`;
}

/** How near a guess came. A place at either end is known only to its tenth. */
export function guessVerdict(guess: number, place: Place): string {
	const { from, to, estimate } = place;
	if (
		estimate === undefined
			? guess >= from && guess <= to
			: Math.abs(guess - estimate) <= 3
	)
		return "Your guess was about right.";
	return guess < (estimate ?? from)
		? `You guessed ${guess}. You're higher up than you thought.`
		: `You guessed ${guess}. You're lower down than you thought.`;
}
