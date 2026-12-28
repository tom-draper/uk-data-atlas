import { PRICING, quote, type PricingConfig, type Quote } from "./pricing";
import { hasDatabase, type DownloadFormat } from "./selection";

/**
 * How a finished order reaches the buyer.
 *
 * No per-module release files are hosted yet: `pnpm data:publish` ships the
 * source tarballs only, and `pnpm delivery:create` stamps one file by hand.
 * So the free step today shows the build commands that produce the same
 * release, and links to the per-dataset files already served. Setting
 * `hostedBaseUrl` to where `data/dist/uk-data-atlas-<release>/` is uploaded
 * turns the step into direct file links, with no other change.
 */
export interface DeliveryConfig {
	/** Base URL of hosted release folders, or null while none are hosted. */
	hostedBaseUrl: string | null;
	repository: string;
}

export const DELIVERY: DeliveryConfig = {
	hostedBaseUrl: null,
	repository: "https://github.com/tom-draper/uk-data-atlas",
};

export interface CheckoutSelection {
	modules: readonly string[];
	formats: readonly DownloadFormat[];
	release: string;
}

export interface DeliveryFile {
	path: string;
	url: string;
}

export type Delivery =
	| { kind: "hosted"; files: DeliveryFile[] }
	| { kind: "build"; commands: string[] };

export type CheckoutResult =
	| {
			kind: "free-download";
			quote: Quote;
			selection: CheckoutSelection;
			delivery: Delivery;
	  }
	| { kind: "checkout"; quote: Quote; url: string };

/** The files of a release that hold the chosen modules, plus the indexes. */
export const releaseFiles = (selection: CheckoutSelection): string[] => [
	"README.md",
	"catalogue.json",
	"licences.json",
	"CHANGELOG.md",
	...selection.modules.flatMap((id) => [
		`${id}/README.md`,
		...(selection.formats.includes("sqlite") && hasDatabase(id)
			? [
					`sqlite/atlas-${id}.sqlite.zst`,
					`sqlite/atlas-${id}.manifest.json`,
				]
			: []),
	]),
	...(selection.formats.includes("parquet") ? ["duckdb-views.sql"] : []),
];

/** The commands that build the same release from the open-source repo. */
export const buildCommands = (
	selection: CheckoutSelection,
	config: DeliveryConfig = DELIVERY,
): string[] => {
	const extra = selection.modules.filter(
		(id) => id !== "core" && hasDatabase(id),
	);
	return [
		`git clone ${config.repository}.git && cd uk-data-atlas`,
		"pnpm install",
		"pnpm data:download",
		"pnpm data:build",
		`pnpm data:dist --release ${selection.release}`,
		...(selection.formats.includes("sqlite") && extra.length > 0
			? [
					`pnpm data:assemble --release ${selection.release} --modules ${extra.join(",")} --out atlas.sqlite`,
				]
			: []),
	];
};

export const deliveryOf = (
	selection: CheckoutSelection,
	config: DeliveryConfig = DELIVERY,
): Delivery => {
	if (config.hostedBaseUrl === null)
		return { kind: "build", commands: buildCommands(selection, config) };
	const base = `${config.hostedBaseUrl.replace(/\/$/, "")}/uk-data-atlas-${selection.release}`;
	return {
		kind: "hosted",
		files: releaseFiles(selection).map((path) => ({
			path,
			url: `${base}/${path}`,
		})),
	};
};

/**
 * Starts a purchase. While payments are off it returns the free download.
 * When they are on, this is where a payment provider's checkout session is
 * created and its URL returned; nothing is wired to one yet.
 */
export const createCheckout = async (
	selection: CheckoutSelection,
	pricing: PricingConfig = PRICING,
	delivery: DeliveryConfig = DELIVERY,
): Promise<CheckoutResult> => {
	const price = quote(pricing);
	if (price.free)
		return {
			kind: "free-download",
			quote: price,
			selection,
			delivery: deliveryOf(selection, delivery),
		};
	// PAYMENT SEAM: create a checkout session for `selection` and return its URL.
	throw new Error("Payments are enabled but no checkout is connected.");
};
