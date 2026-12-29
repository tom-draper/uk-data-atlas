import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { formatPeriod } from "@/lib/docs/catalogue";

const ATLAS = join(
	/* turbopackIgnore: true */ process.cwd(),
	"data/build/atlas.sqlite",
);

/** Every receipt is for one place, so the figures can be read together. */
export const RECEIPT_PLACE = { code: "E08000003", name: "Manchester" };

const whole = (value: number) => value.toLocaleString("en-GB");

interface Shown {
	measure: string;
	/** The breakdown to read, for a measure that has one. */
	members?: string;
	label: string;
	/** What the figure counts, under it on the receipt. */
	unit: string;
	format: (value: number) => string;
	/** The method the build should give it, checked by the tests. */
	method: "published" | "converted" | "derived";
	/** How the published figure became this one. */
	working: string;
}

const AS_PUBLISHED = "Published for this council, used as it is";
const SINCE_2025 = "Published on 2025 council areas, moved onto today's";

/** Regularly published figures a reader will recognise. */
export const SHOWN: readonly Shown[] = [
	{
		measure: "claimant-rate",
		label: "Claimant rate",
		unit: "of residents aged 16 to 64",
		format: (value) => `${value.toFixed(1)}%`,
		method: "derived",
		working: "Claimants divided by residents aged 16 to 64",
	},
	{
		measure: "public-ev-chargers",
		label: "Public EV chargers",
		unit: "charging devices",
		format: whole,
		method: "published",
		working: AS_PUBLISHED,
	},
	{
		measure: "band-d-council-tax",
		label: "Council tax",
		unit: "a year for a band D home",
		format: (value) =>
			value.toLocaleString("en-GB", {
				style: "currency",
				currency: "GBP",
			}),
		method: "published",
		working: AS_PUBLISHED,
	},
	{
		measure: "households-in-temporary-accommodation",
		members: "household-type=all",
		label: "Temporary accommodation",
		unit: "households",
		format: whole,
		method: "converted",
		working: SINCE_2025,
	},
	{
		measure: "planning-applications",
		members: "application-stage=received",
		label: "Planning applications",
		unit: "received in the quarter",
		format: whole,
		method: "converted",
		working: SINCE_2025,
	},
	{
		measure: "recorded-crimes",
		members: "offence=total",
		label: "Recorded crime",
		unit: "offences in the year",
		format: whole,
		method: "published",
		working: AS_PUBLISHED,
	},
	{
		measure: "fuel-poverty-rate",
		label: "Fuel poverty",
		unit: "of households",
		format: (value) => `${value.toFixed(1)}%`,
		method: "converted",
		working: "Neighbourhood counts added up, then divided again",
	},
];

export interface Receipt {
	measure: string;
	label: string;
	value: string;
	unit: string;
	/** The newest period held, as a reader would say it. */
	period: string;
	publisher: string;
	method: string;
	working: string;
	credit: string;
	sql: string;
}

/** The query for one figure, its newest period and its terms. */
export const receiptSql = ({ measure, members }: Shown) =>
	`SELECT o.period, o.value, o.method, src.publisher,
  t.licences, t.commercial_use, t.attribution
FROM v_observation_default o
JOIN v_series_terms t ON t.series_id = o.series_id
JOIN dataset d ON d.slug = o.dataset
JOIN source src ON src.id = d.source_id
WHERE o.measure = '${measure}'${members ? `\n  AND o.members = '${members}'` : ""}
  AND o.geography = 'localAuthority'
  AND o.release = '2026-05-uk-bgc'
  AND o.area_code = '${RECEIPT_PLACE.code}'
ORDER BY o.period DESC LIMIT 1;`;

export interface ReceiptRow {
	period: string;
	value: number;
	method: string;
	publisher: string;
	licences: string;
	commercial_use: number;
	attribution: string;
}

/** The newest figure for each measure shown, or null with no build. */
export const readReceipts = (): Receipt[] | null => {
	if (!existsSync(ATLAS)) return null;
	const db = new DatabaseSync(ATLAS, { readOnly: true });
	try {
		// The terms take most of the time to read, so read them once for all.
		db.exec(
			"CREATE TEMP TABLE v_series_terms AS SELECT * FROM main.v_series_terms",
		);
		const receipts = SHOWN.flatMap((shown) => {
			const sql = receiptSql(shown);
			const row = db.prepare(sql).get() as unknown as
				ReceiptRow | undefined;
			if (!row) return [];
			return {
				measure: shown.measure,
				label: shown.label,
				value: shown.format(row.value),
				unit: shown.unit,
				period: formatPeriod(row.period),
				publisher: row.publisher,
				method: row.method,
				working: shown.working,
				credit: row.attribution,
				sql,
			};
		});
		return receipts.length > 0 ? receipts : null;
	} catch {
		return null;
	} finally {
		db.close();
	}
};
