import { YOUNGEST } from "@uk-data-atlas/datasets/standing";
import type { Workers } from "@uk-data-atlas/datasets/standing";

export const STANDING_PATH = "/where-do-you-stand";

/** Someone's figures, as the page's controls hold them. */
export type View = {
	age: number;
	pay: number;
	workers: Workers;
	/** Their household's wealth, once they have given it. */
	wealth?: number;
};

export const DEFAULT_VIEW: View = { age: 35, pay: 35_000, workers: "fullTime" };

/** The oldest age the slider offers. Nobody older is in a different group. */
export const OLDEST_SHOWN = 80;
export const MOST_PAY = 10_000_000;
export const MOST_WEALTH = 1_000_000_000;

const ALL_EMPLOYEES = "all";

/** A whole number of pounds or years, written "80000", "80,000" or "£80,000". */
function amount(text: string | null, least: number, most: number) {
	const digits = (text ?? "").trim().replace(/^£/, "").replaceAll(",", "");
	if (!/^\d+(\.\d+)?$/.test(digits)) return undefined;
	const value = Math.round(Number(digits));
	return value >= least && value <= most ? value : undefined;
}

/**
 * The figures in an address. It is `answered`, and opens on the answer, only
 * with both an age and pay. Anything the page cannot use is left out.
 */
export function readView(params: Pick<URLSearchParams, "get">): {
	view: View;
	answered: boolean;
} {
	const age = amount(params.get("age"), YOUNGEST, 120);
	const pay = amount(params.get("pay"), 1, MOST_PAY);
	const wealth = amount(params.get("wealth"), 0, MOST_WEALTH);
	return {
		view: {
			age: Math.min(age ?? DEFAULT_VIEW.age, OLDEST_SHOWN),
			pay: pay ?? DEFAULT_VIEW.pay,
			workers:
				params.get("employees") === ALL_EMPLOYEES ? "all" : "fullTime",
			...(wealth !== undefined && { wealth }),
		},
		answered: age !== undefined && pay !== undefined,
	};
}

/** The address that opens on someone's answer. */
export function sharePath({ age, pay, workers, wealth }: View): string {
	const params = new URLSearchParams({ age: `${age}`, pay: `${pay}` });
	if (workers === "all") params.set("employees", ALL_EMPLOYEES);
	if (wealth !== undefined) params.set("wealth", `${wealth}`);
	return `${STANDING_PATH}?${params}`;
}

const LEAST_ON_SLIDER = 3_000;
const MOST_ON_SLIDER = 3_000_000;
const SPREAD = Math.log(MOST_ON_SLIDER / LEAST_ON_SLIDER);

/** Household wealth at a point from 0 to 100 on its slider, rounded to suit. */
export function wealthAtPoint(point: number): number {
	if (point <= 0) return 0;
	const wealth = LEAST_ON_SLIDER * Math.exp((SPREAD * point) / 100);
	const step =
		wealth < 100_000 ? 1_000 : wealth < 1_000_000 ? 10_000 : 50_000;
	return Math.round(wealth / step) * step;
}

export function pointOfWealth(wealth: number): number {
	if (wealth <= LEAST_ON_SLIDER) return 0;
	return Math.min(100, (Math.log(wealth / LEAST_ON_SLIDER) / SPREAD) * 100);
}
