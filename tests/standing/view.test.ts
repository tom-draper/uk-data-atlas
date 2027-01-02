import { expect, it } from "vitest";
import {
	DEFAULT_VIEW,
	pointOfWealth,
	readView,
	sharePath,
	wealthAtPoint,
	type View,
} from "@/lib/standing/view";
import {
	ageHeadline,
	guessVerdict,
	payHeadline,
	taxpayerShare,
	wealthHeadline,
} from "@/lib/standing/words";

const read = (query: string) => readView(new URLSearchParams(query));

it("waits for both an age and pay before answering", () => {
	expect(read("")).toEqual({ view: DEFAULT_VIEW, answered: false });
	expect(read("pay=80000").answered).toBe(false);
	expect(read("age=42").answered).toBe(false);
	expect(read("age=42&pay=80000").answered).toBe(true);
});

it("returns to a shared view", () => {
	const views: View[] = [
		{ age: 42, pay: 80_000, workers: "fullTime" },
		{ age: 20, pay: 9_500, workers: "all", wealth: 0 },
	];
	for (const view of views)
		expect(read(sharePath(view).split("?")[1]!)).toEqual({
			view,
			answered: true,
		});
});

it("reads amounts as people write them and ignores the rest", () => {
	expect(read("age=42&pay=£80,000").view.pay).toBe(80_000);
	expect(read("age=12&pay=80000").answered).toBe(false);
	expect(read("age=42&pay=lots").answered).toBe(false);
	expect(read("age=42&pay=-5").answered).toBe(false);
	expect(read("age=42&pay=1e99").answered).toBe(false);
	expect(read("age=95&pay=20000")).toMatchObject({
		view: { age: 80 },
		answered: true,
	});
});

it("says where someone stands", () => {
	const view: View = { age: 42, pay: 80_000, workers: "fullTime" };
	expect(payHeadline(view)).toBe(
		"On £80,000, you earn more than 89 in 100 full-time employees.",
	);
	expect(ageHeadline(view)).toBe(
		"You earn more than 84 in 100 full-time employees aged 40 to 49.",
	);
	expect(ageHeadline({ ...view, pay: 200_000 })).toBe(
		"You're in the top 10% of full-time employees aged 40 to 49.",
	);
	expect(payHeadline({ ...view, pay: 9_000, workers: "all" })).toBe(
		"On £9,000, you're in the lowest-paid 10% of employees.",
	);
	expect(taxpayerShare(80_000)).toBe("the top 7%");
	expect(taxpayerShare(5_000)).toBeUndefined();
	expect(wealthHeadline(400_000, 42)).toBe(
		"58 to 76 in 100 people your age live in less wealthy households.",
	);
	expect(wealthHeadline(2_000_000, 42)).toBe(
		"Your household is in the wealthiest 6% for your age.",
	);
});

it("judges a guess", () => {
	const place = { from: 80, to: 90, estimate: 89 };
	expect(guessVerdict(45, place)).toContain("higher up");
	expect(guessVerdict(87, place)).toContain("about right");
	expect(guessVerdict(99, place)).toContain("lower down");
	expect(guessVerdict(93, { from: 90, to: 100 })).toContain("about right");
	expect(guessVerdict(50, { from: 0, to: 10 })).toContain("lower down");
});

it("moves the wealth slider there and back", () => {
	expect(wealthAtPoint(0)).toBe(0);
	expect(wealthAtPoint(100)).toBe(3_000_000);
	for (const wealth of [20_000, 400_000, 1_000_000])
		expect(wealthAtPoint(pointOfWealth(wealth))).toBe(wealth);
});
