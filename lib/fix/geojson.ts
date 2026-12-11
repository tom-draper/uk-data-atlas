import { parseNumber } from "./detect";
import type { Diagnosis } from "./diagnose";
import { freeHeader, type Table } from "./table";
import type { JoinedCollection } from "./types";

/**
 * The user's file as a GeoJSON map layer, for QGIS, Tableau or Power BI.
 * The API joins each matched area to its boundary; each row's number in the
 * table rides through the join as its value, so every column of the file can
 * be put back on its area's feature here.
 */

export interface JoinInput {
	/** Each matched area once, valued by its table row. */
	rows: { code: string; value: number }[];
	/** Rows left off because an earlier row has the same area. */
	repeats: number;
}

export function joinInput(diagnosis: Diagnosis): JoinInput {
	const rows: JoinInput["rows"] = [];
	const seen = new Set<string>();
	let repeats = 0;
	const results = [...diagnosis.results].sort((a, b) => a.row - b.row);
	for (const result of results) {
		const matched =
			result.status === "valid" || result.status === "matched";
		if (!matched || !result.area) continue;
		if (seen.has(result.area.code)) {
			repeats++;
			continue;
		}
		seen.add(result.area.code);
		rows.push({ code: result.area.code, value: result.row });
	}
	return { rows, repeats };
}

/**
 * Each feature with its row's columns in place of the join's value. The
 * number columns become numbers, so a GIS reads them as such; the rest stay
 * text as written.
 */
export function withColumns(
	joined: JoinedCollection,
	table: Table,
	numbers: readonly number[],
): JoinedCollection {
	const keys: string[] = ["code", "name"];
	const headers = table.headers.map((header, i) => {
		const key = freeHeader(keys, header || `column_${i + 1}`);
		keys.push(key);
		return key;
	});
	const numeric = new Set(numbers);
	return {
		type: "FeatureCollection",
		name: joined.name,
		attribution: joined.attribution,
		atlasRelease: joined.atlasRelease,
		features: joined.features.map((feature) => {
			const row = table.rows[Number(feature.properties.value)] ?? [];
			const properties: Record<string, unknown> = {
				code: feature.properties.code,
				name: feature.properties.name,
			};
			headers.forEach((key, i) => {
				const cell = row[i] ?? "";
				properties[key] = numeric.has(i) ? parseNumber(cell) : cell;
			});
			return {
				...feature,
				properties,
			} as JoinedCollection["features"][number];
		}),
	};
}
