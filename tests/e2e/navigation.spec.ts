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

test("the Topics menu shows every topic at once", async ({ page }) => {
	await page.goto("/fix");

	const nav = page.getByRole("navigation").first();
	await nav.getByRole("button", { name: "Topics" }).click();
	for (const [name, href] of [
		["Population", "/topics/population"],
		["Ethnicity", "/maps/england/ethnicity"],
		["Health and care", "/topics/health"],
		["House prices and affordability", "/topics/house-prices"],
		["Jobs and unemployment", "/topics/jobs"],
		["Crime", "/topics/crime"],
		["Elections and referendums", "/topics/elections"],
		["Energy use", "/topics/energy"],
		["Broadband and mobile", "/topics/broadband-and-mobile"],
		["All topics", "/topics"],
	]) {
		const link = nav.getByRole("link", { name, exact: true });
		await expect(link).toBeVisible();
		await expect(link).toHaveAttribute("href", href);
	}
});

test("a topic page links each of its measures to its own page", async ({
	page,
}) => {
	await page.goto("/topics/health");

	const main = page.getByRole("main");
	for (const [name, href] of [
		["Life expectancy", "/topics/life-expectancy"],
		["Smoking", "/maps/england/public-health"],
	])
		await expect(
			main.getByRole("link", { name, exact: true }),
		).toHaveAttribute("href", href);

	await main.getByRole("link", { name: "Life expectancy" }).click();
	await expect(page).toHaveURL(/\/topics\/life-expectancy$/);
	await expect(
		main.getByRole("link", { name: "Health and care" }),
	).toHaveAttribute("href", "/topics/health");
});

test("on a phone, topic groups open one at a time", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/fix");

	const nav = page.getByRole("navigation").first();
	const housePrices = nav.getByRole("link", { name: "House prices" });
	const crime = nav.getByRole("link", { name: "Crime" });
	const group = (name: string) =>
		nav.locator("summary").filter({ hasText: name });

	await nav.getByRole("button", { name: "Menu" }).click();
	await group("Topics").click();
	await group("Homes").click();
	await expect(housePrices).toBeVisible();

	await group("Society").click();
	await expect(crime).toBeVisible();
	await expect(housePrices).toBeHidden();
});

test("the nav links the pages visitors look for", async ({ page }) => {
	await page.goto("/fix");

	const nav = page.getByRole("navigation").first();
	for (const [name, href] of [
		["UK Data Atlas", "/"],
		["Places", "/places"],
		["Maps", "/maps"],
		["History", "/history"],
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

test("the footer links Discover on every page but the atlas", async ({
	page,
}) => {
	const discover = page
		.getByRole("navigation", { name: "Footer" })
		.getByRole("link", { name: "Discover" });
	for (const path of ["/", "/fix", "/docs/v1"]) {
		await page.goto(path);
		await expect(discover).toHaveAttribute("href", "/discover");
	}
	await page.goto("/atlas");
	await expect(discover).toHaveCount(0);
});

test("the footer's About links open pages with content", async ({ page }) => {
	const footer = page.getByRole("navigation", { name: "Footer" });
	for (const [name, path, heading] of [
		["About", "/about", "About"],
		["Contact", "/about#contact", "Contact"],
		["Privacy", "/privacy", "Privacy"],
	] as const) {
		await page.goto("/fix");
		await footer.getByRole("link", { name, exact: true }).click();
		await expect(page).toHaveURL(path);
		await expect(
			page.getByRole("heading", { name: heading, exact: true }).first(),
		).toBeVisible();
	}
});

test("the homepage links the latest findings", async ({ page }) => {
	await page.goto("/");
	const findings = page.getByRole("region", {
		name: "What the figures show",
	});
	await expect(
		findings.getByRole("link", { name: "See more in Discover" }),
	).toHaveAttribute("href", "/discover");
	for (const [name, href] of [
		[/^Four in ten children/, "/discover/child-poverty-gap"],
		[/^A typical home costs/, "/discover/house-price-gap"],
		[/^Life expectancy/, "/discover/life-expectancy-record"],
	] as const) {
		await expect(findings.getByRole("link", { name })).toHaveAttribute(
			"href",
			href,
		);
	}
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

test("a comparison charts both places and lets either be swapped", async ({
	page,
}) => {
	await page.goto("/places/compare/E08000003-vs-E08000035");
	await expect(
		page.getByRole("heading", { name: "Over the years" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Change Leeds" }).click();
	await page.getByRole("combobox", { name: "Second place" }).fill("Birm");
	await page
		.getByRole("option", { name: /^Birmingham/ })
		.first()
		.click();
	await expect(page).toHaveURL(/\/places\/compare\/E08000003-vs-E08000025$/);
	await expect(
		page.getByRole("heading", { name: "Manchester vs Birmingham" }),
	).toBeVisible();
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

test("site search finds places, topics and postcodes from any page", async ({
	page,
}) => {
	await page.goto("/fix");
	await page.getByRole("button", { name: "Search", exact: true }).click();

	const dialog = page.getByRole("dialog", { name: "Search the site" });
	const box = dialog.getByRole("combobox");
	const options = dialog.getByRole("option");
	await expect(box).toBeFocused();

	await box.fill("house prices");
	await expect(options.first()).toContainText("Topic");
	await box.fill("Bristol");
	await expect(
		options.filter({ hasText: "Major town or city" }),
	).toBeVisible();
	await box.fill("SW1A 1AA");
	await expect(options.first()).toContainText("SW1A 1AA");

	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await page.keyboard.press("Control+k");
	await box.fill("crime");
	await expect(options.first()).toContainText("Topic");
	await box.press("Enter");
	await expect(page).toHaveURL(/\/topics\/crime$/);
	await expect(dialog).toBeHidden();
});

test("the theme follows the device until it is switched, then is kept", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/fix");
	const root = page.locator("html");
	await expect(root).toHaveAttribute("data-theme", "dark");

	await page
		.getByRole("button", { name: "Switch between light and dark" })
		.click();
	await expect(root).not.toHaveAttribute("data-theme", "dark");

	await page.reload();
	await expect(root).not.toHaveAttribute("data-theme", "dark");
});
