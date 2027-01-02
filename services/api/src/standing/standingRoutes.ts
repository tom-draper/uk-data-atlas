import {
	choices,
	envelope,
	invalidQuery,
	readChoice,
	readWholeNumber,
	type ApiResponse,
	type RouteRequestFor,
} from "../runtime/index.ts";
import { QUERY_RULES } from "../runtime/queryRules";
import { answerStanding } from "./standing";

const RULES = QUERY_RULES["GET /standing"];

const pounds = (name: "pay" | "wealth") =>
	`${name} must be whole pounds in plain digits, such as ${name}=80000, from ${RULES[name].minimum} to ${RULES[name].maximum}.`;

/** Where a salary or a household's wealth stands, from national figures. */
export const handleStandingRoutes = ({
	releaseId,
	parsedUrl: { searchParams },
	segments,
}: RouteRequestFor<never>): ApiResponse | undefined => {
	if (
		segments.length !== 2 ||
		segments[0] !== "v1" ||
		segments[1] !== "standing"
	)
		return undefined;
	const age = readWholeNumber(searchParams.get("age"), RULES.age);
	if (age === null)
		return invalidQuery(
			`age must be a whole number of years from ${RULES.age.minimum} to ${RULES.age.maximum}. Pay is not published for anyone younger.`,
		);
	const pay = readWholeNumber(searchParams.get("pay"), RULES.pay);
	if (pay === null) return invalidQuery(pounds("pay"));
	const wealth = readWholeNumber(searchParams.get("wealth"), RULES.wealth);
	if (wealth === null) return invalidQuery(pounds("wealth"));
	const employees = readChoice(
		searchParams.get("employees"),
		RULES.employees,
	);
	if (employees === null)
		return invalidQuery(`employees must be ${choices(RULES.employees)}.`);
	if (pay === undefined && wealth === undefined)
		return invalidQuery(
			"Give pay, wealth or both, in whole pounds, such as pay=80000.",
		);
	return {
		status: 200,
		body: envelope(
			releaseId,
			answerStanding({ age, pay, wealth, employees }),
		),
	};
};
