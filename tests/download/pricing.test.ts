import { describe, expect, it } from "vitest";
import {
	buildCommands,
	createCheckout,
	deliveryOf,
	releaseFiles,
} from "@/lib/download/checkout";
import {
	PRICING,
	checkPricing,
	formatPrice,
	listPrice,
	quote,
	tierOf,
	type PricingConfig,
} from "@/lib/download/pricing";

const selection = {
	modules: ["core", "politics", "politics-sharealike"],
	formats: ["sqlite" as const],
	release: "2026-12-14",
};

describe("pricing config", () => {
	it("keeps payments off during early access", () => {
		expect(PRICING.paymentsEnabled).toBe(false);
		expect(checkPricing(PRICING)).toEqual([]);
	});

	it("quotes every tier as free while payments are off", () => {
		for (const tier of PRICING.tiers) {
			const price = quote(PRICING, tier.id);
			expect(price.free).toBe(true);
			expect(price.dueMinor).toBe(0);
			expect(price.label).toBe("Free during early access");
		}
	});

	it("lists the set prices", () => {
		expect(listPrice(tierOf(PRICING, "release"))).toBe("£49 / release");
		expect(listPrice(tierOf(PRICING, "updates"))).toBe("£149 / year");
		expect(quote(PRICING).placeholder).toBe(false);
	});

	it("marks unset amounts as placeholders", () => {
		const unset: PricingConfig = {
			...PRICING,
			tiers: PRICING.tiers.map((tier) => ({
				...tier,
				amountMinor: null,
			})),
		};
		expect(listPrice(tierOf(unset, "release"))).toBe("£X / release");
		expect(quote(unset).placeholder).toBe(true);
	});

	it("refuses to enable payments without prices", () => {
		const enabled: PricingConfig = {
			...PRICING,
			paymentsEnabled: true,
			tiers: PRICING.tiers.map((tier) => ({
				...tier,
				amountMinor: null,
			})),
		};
		expect(checkPricing(enabled).length).toBeGreaterThan(0);
	});

	it("quotes the set price once payments are on", () => {
		const priced: PricingConfig = {
			...PRICING,
			paymentsEnabled: true,
			tiers: PRICING.tiers.map((tier) => ({
				...tier,
				amountMinor: 4000,
			})),
		};
		expect(checkPricing(priced)).toEqual([]);
		expect(quote(priced)).toMatchObject({
			free: false,
			dueMinor: 4000,
			label: "£40 / release",
		});
	});

	it("rejects bad amounts and unknown tiers", () => {
		const bad: PricingConfig = {
			...PRICING,
			defaultTier: "missing",
			tiers: [{ ...PRICING.tiers[0], amountMinor: -1.5 }],
		};
		expect(checkPricing(bad)).toHaveLength(3);
		expect(() => tierOf(PRICING, "missing")).toThrow();
	});

	it("formats prices in pounds", () => {
		expect(formatPrice(4000)).toBe("£40");
		expect(formatPrice(4950)).toBe("£49.50");
	});
});

describe("createCheckout", () => {
	it("returns the free download while payments are off", async () => {
		const result = await createCheckout(selection);
		expect(result.kind).toBe("free-download");
		if (result.kind !== "free-download") return;
		expect(result.delivery.kind).toBe("build");
	});

	it("names the modules in the assemble command, less core", () => {
		const commands = buildCommands(selection);
		expect(commands.at(-1)).toBe(
			"pnpm data:assemble --release 2026-12-14 --modules politics,politics-sharealike --out atlas.sqlite",
		);
	});

	it("links hosted files once a base URL is set", () => {
		const delivery = deliveryOf(selection, {
			hostedBaseUrl: "https://files.example.org/",
			repository: "https://example.org/repo",
		});
		expect(delivery.kind).toBe("hosted");
		if (delivery.kind !== "hosted") return;
		expect(delivery.files[0].url).toBe(
			"https://files.example.org/uk-data-atlas-2026-12-14/README.md",
		);
	});

	it("lists the release indexes and the chosen databases", () => {
		const files = releaseFiles(selection);
		expect(files).toContain("licences.json");
		expect(files).toContain("sqlite/atlas-politics-sharealike.sqlite.zst");
		expect(files).not.toContain("duckdb-views.sql");
	});

	it("never offers a database for boundaries, which have none", () => {
		const withBoundaries = {
			...selection,
			modules: ["core", "boundaries", "politics"],
		};
		expect(releaseFiles(withBoundaries)).not.toContain(
			"sqlite/atlas-boundaries.sqlite.zst",
		);
		expect(buildCommands(withBoundaries).at(-1)).toContain(
			"--modules politics --out",
		);
	});
});
