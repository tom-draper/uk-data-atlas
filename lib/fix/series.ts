import { parseNumber } from "./detect";
import type { Diagnosis } from "./diagnose";
import { snake, type LeftOut } from "./convert";
import { rowUpdates } from "./update";
import { freeHeader, type Table } from "./table";

/**
 * Brings a file that spans years onto one release: each year's rows move to
 * the latest release's areas, so a 2020 row for Corby and one for Daventry
 * add up to North Northamptonshire, and every year can be compared.
 *
 * Only whole moves are summed: a code that is still current, or one whose
 * published history gives a single successor. A code that split needs
 * weights to share out, so it is left out, and the areas it fed are marked
 * partial for that year.
 */

export interface Series {
	headers: string[];
	rows: string[][];
	/** Output rows, one per year and area. */
	areas: number;
	/** Input rows whose code moved to a successor. */
	moved: number;
	/** Output rows missing some of their parts. */
	partial: number;
	leftOut: LeftOut[];
}

interface Total {
	period: string;
	code: string;
	name: string;
	sums: (number | null)[];
	from: Set<string>;
	partial: boolean;
}

const tidy = (value: number) => String(Number(value.toFixed(10)));

export function seriesTable(
	table: Table,
	diagnosis: Diagnosis,
	period: number,
	values: readonly number[],
): Series {
	const updates = rowUpdates(diagnosis);
	const totals = new Map<string, Total>();
	const seen = new Map<string, number>();
	const leftOut: LeftOut[] = [];
	const short = new Set<string>();
	let moved = 0;

	const totalFor = (when: string, code: string, name: string) => {
		const key = `${when}\t${code}`;
		let total = totals.get(key);
		if (!total) {
			total = {
				period: when,
				code,
				name,
				sums: values.map(() => null),
				from: new Set(),
				partial: false,
			};
			totals.set(key, total);
		}
		return total;
	};

	const results = [...diagnosis.results].sort((a, b) => a.row - b.row);
	for (const result of results) {
		const line = table.sourceLines[result.row];
		const update = updates.get(result.row);
		const row = table.rows[result.row] ?? [];
		const when = (row[period] ?? "").trim();
		if (!update || update.change === "empty") continue;
		if (!when) {
			leftOut.push({ line, value: result.value, reason: "no year" });
			continue;
		}
		const input = result.value.trim().toUpperCase();
		const repeat = seen.get(`${when}\t${input}`);
		if (repeat !== undefined) {
			leftOut.push({
				line,
				value: result.value,
				reason: `same area as line ${repeat} in ${when}`,
			});
			continue;
		}
		seen.set(`${when}\t${input}`, line);

		switch (update.change) {
			case "current":
			case "updated": {
				const [area] = update.areas;
				const total = totalFor(when, area.code, area.name);
				total.from.add(result.area?.code ?? input);
				if (update.change === "updated") moved++;
				values.forEach((column, i) => {
					const cell = row[column] ?? "";
					const number = parseNumber(cell);
					if (number === null) {
						total.partial = true;
						return;
					}
					total.sums[i] = (total.sums[i] ?? 0) + number;
				});
				break;
			}
			case "split":
				for (const area of update.areas)
					short.add(`${when}\t${area.code}`);
				leftOut.push({
					line,
					value: result.value,
					reason: `split into ${update.areas.map((a) => a.code).join(", ")}, which needs weights to share out`,
				});
				break;
			case "no-successor":
				leftOut.push({
					line,
					value: result.value,
					reason: "no published successor",
				});
				break;
			case "not-checked":
				leftOut.push({
					line,
					value: result.value,
					reason: "history not checked",
				});
				break;
			case "not-matched":
				leftOut.push({
					line,
					value: result.value,
					reason: "area not matched",
				});
				break;
		}
	}

	for (const [key, total] of totals) if (short.has(key)) total.partial = true;

	const ordered = [...totals.values()].sort(
		(a, b) =>
			a.period.localeCompare(b.period, "en", { numeric: true }) ||
			a.code.localeCompare(b.code),
	);

	const stem = snake(diagnosis.latest?.geography ?? "area");
	const headers: string[] = [];
	const add = (wanted: string) => headers.push(freeHeader(headers, wanted));
	add(table.headers[period] || "year");
	add(`${stem}_code`);
	add(`${stem}_name`);
	for (const column of values) add(table.headers[column] || "value");
	add("from_codes");
	add("coverage");

	const rows = ordered.map((total) => [
		total.period,
		total.code,
		total.name,
		...total.sums.map((sum) => (sum === null ? "" : tidy(sum))),
		[...total.from].join(" + "),
		total.partial ? "partial" : "complete",
	]);

	return {
		headers,
		rows,
		areas: rows.length,
		moved,
		partial: ordered.filter((total) => total.partial).length,
		leftOut,
	};
}
