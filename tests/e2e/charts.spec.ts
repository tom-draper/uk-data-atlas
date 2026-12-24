import { expect, test } from "@playwright/test";

test("a history chart reads the year under the mouse and measures a drag", async ({
	page,
}) => {
	await page.goto("/history");
	const chart = page.getByRole("slider", { name: "House prices" });
	await chart.scrollIntoViewIfNeeded();
	const { x, y, width, height } = (await chart.boundingBox())!;
	const reading = chart.locator("[data-reading]");
	const middle = y + height / 2;

	// Server-rendered, so the pointer may get there before the chart is live.
	await expect(async () => {
		await page.mouse.move(x + 5, middle);
		await page.mouse.move(x, middle);
		await expect(reading).toHaveText("1969£3,531", { timeout: 200 });
	}).toPass();

	await page.mouse.down();
	await page.mouse.move(x + width, middle, { steps: 4 });
	await page.mouse.up();
	await expect(reading).toContainText("1969 to ");
	await expect(reading).toContainText("+£");

	await page.mouse.click(x, middle);
	await expect(reading).toHaveText("1969£3,531");
	await page.mouse.move(x, y - 200);
	await expect(reading).toHaveCount(0);
});

test("a history chart can be read with the arrow keys", async ({ page }) => {
	await page.goto("/history");
	const chart = page.getByRole("slider", { name: "House prices" });
	const reading = chart.locator("[data-reading]");
	await chart.focus();
	await expect(async () => {
		await chart.press("Home");
		await expect(reading).toHaveText("1969£3,531", { timeout: 200 });
	}).toPass();
	await chart.press("Shift+End");
	await expect(chart).toHaveAttribute("aria-valuetext", /1969 to \d+: .*\+£/);
	await chart.press("Escape");
	await expect(reading).toHaveCount(0);
});

test("a ranked chart reads the council under the mouse, by key and by name", async ({
	page,
}) => {
	await page.goto("/discover/child-poverty-gap");
	const chart = page.getByRole("slider", { name: /^Children under 16/ });
	const reading = chart.locator("[data-reading]");
	await expect(async () => {
		await chart.press("Home");
		await expect(reading).toHaveText("1 of 361Pendle 40.6%", {
			timeout: 200,
		});
	}).toPass();
	await chart.press("End");
	await expect(reading).toHaveText("361 of 361Richmond upon Thames 5.2%");
	await chart.press("Escape");
	await expect(reading).toHaveCount(0);

	const { x, y, height } = (await chart.boundingBox())!;
	await page.mouse.move(x + 1, y + height / 2);
	await expect(reading).toContainText("Pendle");

	// A chosen council stays marked once the mouse has left.
	await page.getByLabel("Find a council").selectOption("Leeds");
	await page.mouse.move(x, y - 200);
	await expect(reading).toContainText("Leeds");
});
