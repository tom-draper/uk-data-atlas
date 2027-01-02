import { expect, test } from "@playwright/test";

test("two measures can be picked, swapped and shared", async ({ page }) => {
	await page.goto("/relationships");
	const side = page.getByLabel("Up the side");
	const bottom = page.getByLabel("Along the bottom");
	await expect(side).toHaveValue("ownership");

	await page
		.getByRole("button", { name: "Poverty and life expectancy" })
		.click();
	await expect(
		page.getByRole("heading", {
			name: "Where child poverty is higher, life expectancy tends to be lower.",
		}),
	).toBeVisible();

	await page.getByRole("button", { name: "Swap the measures" }).click();
	await expect(side).toHaveValue("child-poverty");
	await expect(bottom).toHaveValue("life-expectancy");

	// Council tax is published for England alone.
	await side.selectOption("council-tax");
	await expect(
		page.getByText("No figures for Wales, Scotland or Northern Ireland"),
	).toBeVisible();

	await page.reload();
	await expect(side).toHaveValue("council-tax");
	await expect(bottom).toHaveValue("life-expectancy");
});

test("a council can be found, and picked from the plot", async ({ page }) => {
	await page.goto("/relationships");
	const search = page.getByRole("combobox", { name: "Find a council" });
	await search.fill("leed");
	await search.press("Enter");
	await expect(page).toHaveURL(/council=E08000035/);
	await expect(page.getByRole("link", { name: "Leeds" })).toHaveAttribute(
		"href",
		"/places/E08000035",
	);

	await page.getByRole("button", { name: "Clear Leeds" }).click();
	await expect(page).not.toHaveURL(/council=/);

	const plot = page.getByRole("img", { name: /^Home ownership against/ });
	await plot.locator("circle").nth(100).click({ force: true });
	await expect(page).toHaveURL(/council=/);
});
