import assert from "node:assert/strict";
import { test } from "vitest";
import { answerStanding } from "../src/standing/standing";
import { standingContract } from "../src/standing/standingContract";
import { route as routeRequest } from "./boundRoute";
import { startCharacterization } from "./httpCharacterization";
import { testContext } from "./routeFixtures";

type Answer = ReturnType<typeof answerStanding>;

const get = (query: string) =>
	routeRequest("GET", `/v1/standing${query}`, testContext()) as {
		status: number;
		body: { data: Answer; detail?: string };
	};

const schema =
	standingContract.responses[200].content["application/json"].schema;

test("places pay and wealth, among everyone and by age", () => {
	const { status, body } = get("?age=42&pay=80000&wealth=400000");
	assert.equal(status, 200);
	schema.parse(body);
	const { pay, wealth, sources } = body.data;
	assert.deepEqual(pay?.amongEmployees.place, {
		from: 80,
		to: 90,
		estimate: 89,
	});
	assert.equal(pay?.amongAge?.ages, "40-49");
	assert.equal(
		pay?.amongAge?.summary,
		"About 84 in 100 full-time employees aged 40 to 49 are paid less.",
	);
	assert.equal(
		pay?.amongTaxpayers.summary,
		"In the top 7% of income tax payers.",
	);
	assert.equal(wealth?.amongAge?.ages, "35-44");
	assert.equal(wealth?.amongAge?.place.estimate, undefined);
	assert.deepEqual(Object.keys(sources), ["pay", "taxpayers", "wealth"]);
});

test("answers only what was asked", () => {
	const pay = get("?pay=30000").body.data;
	assert.equal(pay.pay?.amongAge, undefined);
	assert.equal(pay.wealth, undefined);
	assert.deepEqual(Object.keys(pay.sources), ["pay", "taxpayers"]);
	const wealth = get("?wealth=0").body.data;
	assert.equal(wealth.pay, undefined);
	assert.deepEqual(Object.keys(wealth.sources), ["wealth"]);
});

test("counts part-time employees when asked", () => {
	const fullTime = get("?pay=30000").body.data.pay!.amongEmployees;
	const all = get("?pay=30000&employees=all").body.data.pay!.amongEmployees;
	assert.ok(all.place.estimate! > fullTime.place.estimate!);
	assert.match(all.summary, /in 100 employees are paid less/);
});

test("says only what is published at either end", () => {
	const top = get("?pay=5000000&wealth=5000000").body.data;
	assert.match(
		top.pay!.amongEmployees.summary,
		/^In the highest-paid \d+% of full-time employees\.$/,
	);
	assert.equal(
		top.pay!.amongTaxpayers.summary,
		"In the top 1% of income tax payers.",
	);
	assert.match(
		top.wealth!.amongEveryone.summary,
		/^In the wealthiest \d+% of people\.$/,
	);
	const bottom = get("?pay=0&wealth=0").body.data;
	assert.match(bottom.pay!.amongEmployees.summary, /^In the lowest-paid/);
	assert.match(bottom.pay!.amongTaxpayers.summary, /too low to pay it/);
	assert.match(bottom.wealth!.amongEveryone.summary, /least wealthy/);
});

test.each([
	["", /pay, wealth or both/],
	["?age=42", /pay, wealth or both/],
	["?pay=80,000", /pay must be whole pounds/],
	["?pay=80000.50", /pay must be whole pounds/],
	["?pay=-1", /pay must be whole pounds/],
	["?wealth=lots", /wealth must be whole pounds/],
	["?pay=80000&age=17", /age must be a whole number of years from 18/],
	["?pay=80000&employees=partTime", /employees must be fullTime or all/],
])("refuses %s", (query, detail) => {
	const { status, body } = get(query);
	assert.equal(status, 400);
	assert.match(body.detail!, detail);
});

test("the documented example is the real answer", () => {
	const { example } =
		standingContract.responses[200].content["application/json"];
	assert.deepEqual(
		example.data,
		answerStanding({
			age: 42,
			pay: 80000,
			wealth: 400000,
			employees: "fullTime",
		}),
	);
});

test("is served over HTTP", async (t) => {
	const send = await startCharacterization(t, testContext());
	const answer = await send({ path: "/v1/standing?pay=80000&age=42" });
	assert.equal(answer.status, 200);
	assert.match(answer.body, /"estimate":84/);
});
