import { expect, test } from "@playwright/test";

test("the Tools menu opens, closes on Escape and on an outside click", async ({
	page,
}) => {
	await page.goto("/fix");

	const nav = page.getByRole("navigation").first();
	const tools = nav.getByRole("button", { name: "Tools" });
	const compare = nav.getByRole("link", { name: "Compare places" });

	await expect(tools).toHaveAttribute("aria-expanded", "false");
	await expect(compare).toBeHidden();

	await tools.click();
	await expect(tools).toHaveAttribute("aria-expanded", "true");
	await expect(
		nav.getByRole("link", { name: "Fix your data" }),
	).toHaveAttribute("href", "/fix");
	await expect(compare).toHaveAttribute("href", "/places/compare");

	await page.keyboard.press("Escape");
	await expect(tools).toHaveAttribute("aria-expanded", "false");
	await expect(tools).toBeFocused();

	await tools.click();
	await expect(compare).toBeVisible();
	await page.mouse.click(5, 400);
	await expect(tools).toHaveAttribute("aria-expanded", "false");
});

test("the nav links the pages visitors look for", async ({ page }) => {
	await page.goto("/fix");

	const nav = page.getByRole("navigation").first();
	for (const [name, href] of [
		["UK Data Atlas", "/"],
		["Places", "/places"],
		["Maps", "/maps"],
		["History", "/history"],
		["Discover", "/discover"],
		["Data", "/data"],
		["GitHub", "https://github.com/tom-draper/uk-data-atlas"],
	]) {
		await expect(
			nav.getByRole("link", { name, exact: true }),
		).toHaveAttribute("href", href);
	}
	await expect(
		nav.getByRole("link", { name: "Atlas", exact: true }),
	).toHaveCount(0);
});

test("the data page links the datasets, boundaries, download and API", async ({
	page,
}) => {
	await page.goto("/data");

	const main = page.getByRole("main");
	for (const [name, href] of [
		["Datasets", "/datasets"],
		["Boundaries", "/boundaries"],
		["Download", "/download"],
		["API", "/docs/v1"],
	]) {
		await expect(
			main.getByRole("link", { name, exact: true }),
		).toHaveAttribute("href", href);
	}
});

test("two places of a kind can be picked and compared", async ({ page }) => {
	await page.goto("/places/compare");

	await page.getByRole("combobox", { name: "First place" }).fill("Leeds");
	await page.getByRole("option", { name: /Leeds.*E08000035/ }).click();
	await page.getByRole("combobox", { name: "Second place" }).fill("Manch");
	await page.getByRole("option", { name: /Manchester.*E08000003/ }).click();
	await page.getByRole("link", { name: "Compare", exact: true }).click();

	// The dev server compiles the page on its first visit.
	await expect(page).toHaveURL(/\/places\/compare\/E08000003-vs-E08000035$/, {
		timeout: 30_000,
	});
});

test("the old geographies address redirects to boundaries", async ({
	page,
}) => {
	await page.goto("/geographies#wards");

	await expect(page).toHaveURL(/\/boundaries#wards$/);
	await expect(
		page.getByRole("heading", { level: 1, name: "Boundaries" }),
	).toBeVisible();
});

test("the old API docs geography pages redirect to boundaries", async ({
	page,
}) => {
	await page.goto("/docs/v1/geographies/wards");

	await expect(page).toHaveURL(/\/docs\/v1\/boundaries\/wards$/);
});
