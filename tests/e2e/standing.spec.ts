import { expect, test } from "@playwright/test";

const PAGE = "/where-do-you-stand";
const SHARED = `${PAGE}?age=42&pay=80000`;

test("a guess is taken before the answer is shown", async ({ page }) => {
	await page.goto(PAGE);
	const pay = page.getByLabel("Your pay before tax, a year");
	await pay.fill("80,000");
	await expect(page.getByText("on £80,000 a year")).toBeVisible();
	await expect(page.getByRole("button", { name: "Share" })).toBeHidden();

	await page.getByLabel("Your guess").fill("40");
	await page.getByRole("button", { name: "Show me" }).click();
	await expect(
		page.getByRole("heading", { name: /^On £80,000, you earn more than/ }),
	).toBeVisible();
	await expect(page.getByText(/^You guessed 40/)).toBeVisible();

	await page.getByRole("button", { name: /^Ages 22–29/ }).click();
	await expect(
		page.getByRole("heading", { name: /aged 22 to 29\.$/ }),
	).toBeVisible();

	await page.getByRole("button", { name: /£300k to £500k/ }).click();
	await expect(
		page.getByRole("heading", { name: /less wealthy households/ }),
	).toBeVisible();
	await expect(page).toHaveURL(PAGE);
});

test("sharing copies the figures and leaves the address alone", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.goto(SHARED);
	// The answer is there before the controls work.
	await expect(async () => {
		await page.getByLabel("Your age").fill("49");
		await page.getByLabel("Your age").fill("50");
		await expect(page).toHaveURL(PAGE, { timeout: 500 });
	}).toPass();
	await page.getByRole("button", { name: "Share" }).click();
	await expect(page.getByText("Link copied")).toBeVisible();
	await expect(page).toHaveURL(PAGE);
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied).toContain(`${PAGE}?age=50&pay=80000`);
});

test.describe("without scripts", () => {
	test.use({ javaScriptEnabled: false });

	test("a shared address answers in its own HTML", async ({ page }) => {
		await page.goto(SHARED);
		await expect(
			page.getByRole("heading", {
				name: /^On £80,000, you earn more than/,
			}),
		).toBeVisible();
		await expect(page.locator('meta[name="description"]')).toHaveAttribute(
			"content",
			/^On £80,000/,
		);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			"href",
			/\/where-do-you-stand$/,
		);
	});
});
