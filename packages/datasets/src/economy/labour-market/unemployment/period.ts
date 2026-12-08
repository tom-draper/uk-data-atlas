import { periods } from "../../../declaration/statistics.ts";

/** Years to 2003 are April to March; later ones are calendar years. */
export const unemploymentPeriod = (key: string) =>
	Number(key) <= 2003
		? periods.financialYear(Number(key))
		: periods.year(Number(key));
