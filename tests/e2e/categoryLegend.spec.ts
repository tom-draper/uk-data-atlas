import { expect, test } from "@playwright/test";

test("selecting a local-election party filters its active chart", async ({
	page,
}) => {
	await page.goto(
		"/atlas?location=Greater%20Manchester&dataset=local-election&period=2024",
	);

	const chart = page
		.locator('button[title^="House of Commons Library"]')
		.filter({ hasText: "Local Elections [2024]" })
		// The mapped card is pinned above the list, which keeps a hidden copy.
		.first();
	await expect(chart).toBeVisible({ timeout: 60_000 });

	const labour = page.getByTestId("category-legend-LAB");
	await labour.click();

	await expect(labour).toHaveClass(/ring-1/);
	await expect(chart).toContainText("LAB:");
	await expect(chart).not.toContainText("CON:");
});

test("selecting turnout keeps the election party legend in place", async ({
	page,
}) => {
	await page.goto(
		"/atlas?location=Greater%20Manchester&dataset=local-election&period=2024",
	);

	const chart = page
		.locator('button[title^="House of Commons Library"]')
		.filter({ hasText: "Local Elections [2024]" })
		// The mapped card is pinned above the list, which keeps a hidden copy.
		.first();
	await expect(chart).toBeVisible({ timeout: 60_000 });

	const labour = page.getByTestId("category-legend-LAB");
	await expect(labour).toBeVisible({ timeout: 60_000 });
	const before = await labour.boundingBox();

	await page.getByRole("button", { name: "Turnout", exact: true }).click();

	await expect(labour).toBeVisible();
	expect(await labour.boundingBox()).toMatchObject({ y: before?.y });
	await expect(page.getByText("Voter turnout", { exact: true })).toHaveCount(
		0,
	);
});
