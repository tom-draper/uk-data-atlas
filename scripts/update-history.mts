import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { HistoryFile, HistorySeries } from "../lib/history/types.ts";

/**
 * Rewrites the national figures behind the history page from their
 * publishers. One request at a time: the ONS refuses a burst of them.
 */
const root = dirname(dirname(fileURLToPath(import.meta.url)));

const ONS = {
	cpi: "/economy/inflationandpriceindices/timeseries/d7g7/mm23",
	rpi: "/economy/inflationandpriceindices/timeseries/czbh/mm23",
	unemployment:
		"/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms",
	pay: "/employmentandlabourmarket/peopleinwork/earningsandworkinghours/timeseries/kab9/emp",
	realPay:
		"/employmentandlabourmarket/peopleinwork/earningsandworkinghours/timeseries/a3wx/lms",
	gdpPerHead: "/economy/grossdomesticproductgdp/timeseries/ihxw/ukea",
	debt: "/economy/governmentpublicsectorandtaxes/publicsectorfinance/timeseries/hf6x/pusf",
	population:
		"/peoplepopulationandcommunity/populationandmigration/populationestimates/timeseries/ukpop/pop",
};

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

const monthIndex = (short: string) =>
	MONTHS.findIndex((month) =>
		month.toLowerCase().startsWith(short.toLowerCase()),
	);

async function fetchText(url: string) {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0" },
	});
	return response.ok ? response.text() : null;
}

/** A run of years with no gaps, so a missing one can't pass unseen. */
function yearly(id: string, rows: (readonly [number, number])[]) {
	rows.forEach(([year, value], index) => {
		if (!Number.isFinite(value) || year !== rows[0]![0] + index) {
			throw new Error(`${id}: expected an unbroken run at ${year}`);
		}
	});
	if (rows.length < 20) throw new Error(`${id}: only ${rows.length} years`);
	return { from: rows[0]![0], values: rows.map(([, value]) => value) };
}

async function onsSeries(id: string, path: string): Promise<HistorySeries> {
	const text = await fetchText(
		`https://www.ons.gov.uk/generator?format=csv&uri=${path}`,
	);
	if (!text) throw new Error(`${id}: the ONS refused ${path}`);
	const rows = text
		.split(/\r?\n/)
		.map((line) => line.split(",").map((cell) => cell.replaceAll('"', "")));
	const released = rows.find(([name]) => name === "Release date")?.[1];
	const [day, month, year] = released?.split("-") ?? [];
	if (!day || !month || !year) throw new Error(`${id}: no release date`);
	// The ONS leaves years before a series begins empty, or as 0.
	const from = rows.findIndex(
		([name, value]) => /^\d{4}$/.test(name!) && Number(value) !== 0,
	);
	const years = rows
		.slice(from)
		.filter(([name]) => /^\d{4}$/.test(name!))
		.map(([name, value]) => [Number(name), Number(value)] as const);
	const [name, value] = rows.findLast(
		([name, value]) => /^\d{4}( [A-Z]{3})?$/.test(name!) && value,
	)!;
	const [latestYear, latestMonth] = name!.split(" ");
	return {
		...yearly(id, years),
		latest: {
			value: Number(value),
			when: latestMonth
				? `${MONTHS[monthIndex(latestMonth)]} ${latestYear}`
				: latestYear!,
		},
		released: `${year}-${month}-${day}`,
	};
}

/** Bank Rate as it stood at the end of each full year, and as it is now. */
async function bankRate(): Promise<HistorySeries> {
	const text = await fetchText(
		"https://www.bankofengland.co.uk/boeapps/database/Bank-Rate.asp",
	);
	const thisYear = new Date().getUTCFullYear();
	const changes = [
		...(text ?? "").matchAll(
			/<td[^>]*>\s*(\d{2}) (\w{3}) (\d{2})\s*<\/td>\s*<td[^>]*>\s*([\d.]+)\s*<\/td>/g,
		),
	]
		.map(([, day, month, short, rate]) => {
			const century = Number(short) > thisYear % 100 ? 1900 : 2000;
			return {
				day: Number(day),
				month: monthIndex(month!),
				year: century + Number(short),
				rate: Number(rate),
			};
		})
		.reverse();
	const last = changes.at(-1);
	if (!last) throw new Error("bankRate: no changes found");
	const years = [];
	for (let year = changes[0]!.year; year < thisYear; year++) {
		const stood = changes.findLast((change) => change.year <= year)!;
		years.push([year, stood.rate] as const);
	}
	const pad = (part: number) => String(part).padStart(2, "0");
	return {
		...yearly("bankRate", years),
		latest: {
			value: last.rate,
			when: `${last.day} ${MONTHS[last.month]} ${last.year}`,
		},
		released: `${last.year}-${pad(last.month + 1)}-${pad(last.day)}`,
	};
}

/** The average UK house price over each full year. */
async function housePrice(): Promise<HistorySeries> {
	const now = new Date();
	// Each month's file replaces the last, and comes out about two later.
	for (let back = 1; back <= 5; back++) {
		const month = new Date(
			Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back),
		);
		const text = await fetchText(
			`https://publicdata.landregistry.gov.uk/market-trend-data/house-price-index-data/Average-prices-${month.toISOString().slice(0, 7)}.csv`,
		);
		if (!text?.startsWith("Date,Region_Name,Area_Code,Average_Price")) {
			continue;
		}
		const prices = new Map<number, number[]>();
		let latest = { value: 0, when: "" };
		for (const line of text.split(/\r?\n/)) {
			const [date, , code, price] = line.split(",");
			if (code !== "K02000001") continue;
			const year = Number(date!.slice(0, 4));
			prices.set(year, [...(prices.get(year) ?? []), Number(price)]);
			latest = {
				value: Number(price),
				when: `${MONTHS[Number(date!.slice(5, 7)) - 1]} ${year}`,
			};
		}
		const years = [...prices]
			.filter(([, months]) => months.length === 12)
			.map(([year, months]) => {
				const total = months.reduce((sum, price) => sum + price, 0);
				return [year, Math.round(total / 12)] as const;
			});
		return { ...yearly("housePrice", years), latest };
	}
	throw new Error("housePrice: no recent file found");
}

const series: Record<string, HistorySeries> = {
	bankRate: await bankRate(),
	housePrice: await housePrice(),
};
for (const [id, path] of Object.entries(ONS)) {
	series[id] = await onsSeries(id, path);
	await wait(5000);
}
writeFileSync(
	join(root, "lib/history/series.json"),
	`${JSON.stringify(series as HistoryFile, null, "\t")}\n`,
);
for (const [id, { from, values, latest }] of Object.entries(series)) {
	console.log(
		`${id}: ${from} to ${from + values.length - 1}, latest ${latest.value} (${latest.when})`,
	);
}
