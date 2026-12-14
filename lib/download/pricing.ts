/**
 * The one place that says what a download costs. Payments are off during
 * early access, so every quote is free. Turning `paymentsEnabled` on and
 * filling the amounts is the only change pricing needs; `createCheckout`
 * then sends the buyer to a checkout instead of the free download.
 *
 * A release is a one-off payment. The yearly tier renews each year and can
 * be cancelled any time, keeping every release already delivered.
 */

export type Currency = "GBP";

export interface PriceTier {
	id: string;
	label: string;
	/** Price in pence, or null while the price is not decided. */
	amountMinor: number | null;
	/** What the price buys, such as "release" or "year". */
	per: string;
	/** Shown when the amount is null. */
	placeholder: string;
	/** How the price is charged, such as "Paid once". */
	billing: string;
	summary: string;
	includes: readonly string[];
}

export interface PricingConfig {
	currency: Currency;
	paymentsEnabled: boolean;
	tiers: readonly PriceTier[];
	/** The tier the selector quotes. */
	defaultTier: string;
}

export const PRICING: PricingConfig = {
	currency: "GBP",
	paymentsEnabled: false,
	defaultTier: "release",
	tiers: [
		{
			id: "release",
			label: "One release",
			// One-off payment.
			amountMinor: 4900,
			per: "release",
			placeholder: "£X",
			billing: "Paid once",
			summary: "The modules you choose, from the current dated release.",
			includes: [
				"SQLite and Parquet for the chosen modules",
				"README, catalogue, licences and changelog",
				"SHA-256 checksums for every file",
			],
		},
		{
			id: "updates",
			label: "Every release for a year",
			// Renews yearly.
			amountMinor: 14900,
			per: "year",
			placeholder: "£Y",
			billing:
				"Renews yearly. Cancel any time and keep every release you downloaded.",
			summary: "Each new release of the same modules as it is published.",
			includes: [
				"Everything in one release",
				"New releases as sources update",
				"Changelog of what moved between releases",
			],
		},
	],
};

/** Copy shown beside the price. */
export const PRICING_COPY = {
	covers: "The price pays for keeping the atlas current: fetching each source as it updates, checking values, rebuilding crosswalks and publishing a dated release.",
	earlyAccess:
		"Free during early access. Downloads taken now stay yours under the source licences.",
} as const;

export const formatPrice = (
	amountMinor: number,
	currency: Currency = PRICING.currency,
): string =>
	new Intl.NumberFormat("en-GB", {
		style: "currency",
		currency,
		minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
	}).format(amountMinor / 100);

export const tierOf = (
	config: PricingConfig,
	id: string = config.defaultTier,
): PriceTier => {
	const tier = config.tiers.find((candidate) => candidate.id === id);
	if (!tier) throw new Error(`No price tier ${id}.`);
	return tier;
};

/** The list price of a tier, as shown: "£40 / release" or "£X / release". */
export const listPrice = (tier: PriceTier): string =>
	`${tier.amountMinor === null ? tier.placeholder : formatPrice(tier.amountMinor)} / ${tier.per}`;

export interface Quote {
	tier: string;
	/** What the buyer pays now, in pence. Zero while payments are off. */
	dueMinor: number;
	/** The price label, marked when it is a placeholder. */
	listPrice: string;
	placeholder: boolean;
	free: boolean;
	label: string;
}

/**
 * What a selection costs now. The price is per tier, not per module, so the
 * modules only matter once per-module prices exist.
 */
export const quote = (
	config: PricingConfig = PRICING,
	tierId: string = config.defaultTier,
): Quote => {
	const tier = tierOf(config, tierId);
	const placeholder = tier.amountMinor === null;
	const free = !config.paymentsEnabled || tier.amountMinor === 0;
	return {
		tier: tier.id,
		dueMinor: free ? 0 : (tier.amountMinor ?? 0),
		listPrice: listPrice(tier),
		placeholder,
		free,
		label: free ? "Free during early access" : listPrice(tier),
	};
};

/** Problems that must be fixed before payments can be enabled. */
export const checkPricing = (config: PricingConfig): string[] => {
	const problems: string[] = [];
	if (!config.tiers.some((tier) => tier.id === config.defaultTier))
		problems.push(`Default tier ${config.defaultTier} does not exist.`);
	const ids = config.tiers.map(({ id }) => id);
	if (new Set(ids).size !== ids.length) problems.push("Tier ids repeat.");
	for (const tier of config.tiers) {
		if (tier.amountMinor !== null && !Number.isInteger(tier.amountMinor))
			problems.push(`${tier.id}: amount must be whole pence.`);
		if (tier.amountMinor !== null && tier.amountMinor < 0)
			problems.push(`${tier.id}: amount cannot be negative.`);
		if (config.paymentsEnabled && tier.amountMinor === null)
			problems.push(`${tier.id}: set a price before enabling payments.`);
	}
	return problems;
};
