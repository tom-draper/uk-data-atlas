import { expect, test } from "@playwright/test";

test("an old link to a location and view opens that map's page", async ({
	page,
}) => {
	await page.goto(
		"/atlas?location=North%20Wales&dataset=population&period=2022&view=age",
	);

	await expect(page).toHaveURL(/\/atlas\/north-wales\/population-age$/);
	await expect(page).toHaveTitle(/North Wales/);
});

test("an old link to only a location opens its default map", async ({
	page,
}) => {
	await page.goto("/atlas?location=Greater%20Manchester");

	await expect(page).toHaveURL(
		/\/atlas\/greater-manchester\/local-election\?period=2024$/,
	);
	await expect(page).toHaveTitle(/Greater Manchester/);
});
