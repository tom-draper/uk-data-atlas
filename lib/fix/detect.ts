import { guessParentColumn } from "@/lib/data/custom/columns";
import { gridRefKey, type CoordinateColumns } from "./points";
import { postcodeKey } from "./postcodes";
import type { Table } from "./table";

/**
 * Works out which column holds areas and which hold numbers, from the values
 * themselves. Headers only break ties, so a column called "id" full of GSS
 * codes is still found.
 */

/** Shaped like a code but maybe mistyped: a letter and some digits. */
const CODE_LIKE = /^[A-Za-z]\d{4,12}$/;
const NUMBER = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/;
const NAME_HEADER =
	/name|area|place|ward|authority|council|district|borough|constituency|county|region|lsoa|msoa/i;
const NOT_A_VALUE_HEADER =
	/^(year|yr|period|date|month|quarter|id|row|index)$/i;

/**
 * A year or period: "2021", "2019/20", "2019-2020", "2021-03", "2021-03-31",
 * "2021 Q1", "Q1 2021" or "FY2021".
 */
const PERIOD =
	/^(?:(?:19|20)\d{2}(?:[/-]\d{2,4}(?:[/-]\d{2})?|\s*-?\s*Q[1-4])?|Q[1-4]\s*(?:19|20)\d{2}|FY\s?\d{2,4}(?:[/-]\d{2,4})?)$/i;
const PERIOD_WORD = /^(year|yr|years|period|date|time|month|quarter|fy)$/;

/** Least share of filled cells that must look like codes or numbers. */
const CODE_SHARE = 0.6;
const NUMBER_SHARE = 0.9;

export interface ColumnProfile {
	index: number;
	header: string;
	/** Cells with a value, leaving out suppression markers. */
	filled: number;
	codeShare: number;
	numberShare: number;
	textShare: number;
	postcodeShare: number;
	gridRefShare: number;
	periodShare: number;
}

export interface Detection {
	/** The column holding area codes or names, or null if none was found. */
	area: number | null;
	kind: "code" | "name" | null;
	/** A column of parent names or codes that settles shared names. */
	parent: number | null;
	/** Numeric columns, in table order. */
	values: number[];
	/** A column of unit postcodes, whose areas can be looked up. */
	postcode: number | null;
	/** Columns of coordinates, whose areas can be looked up. */
	coordinates: CoordinateColumns | null;
	/** A column of years or periods, for files that span several. */
	period: number | null;
}

/** Reads "1,234", "12.5" or "-3" as numbers; anything else is not one. */
/**
 * Cells statistics publishers write where they withhold a number or have
 * none: "[c]" confidential, "[x]" not available, "[low]", "..", "-", "*".
 */
const MARKER =
	/^\[?(?:c|x|z|u|w|s|low|n\/?a|\.{2,3}|:|-|–|—|~|\*{1,3}|suppressed|redacted)\]?$/i;

export function isSuppressionMarker(value: string): boolean {
	return MARKER.test(value.trim());
}

export function parseNumber(value: string): number | null {
	const trimmed = value.trim();
	if (!trimmed || !NUMBER.test(trimmed) || !/\d/.test(trimmed)) return null;
	const number = Number(trimmed.replace(/,/g, ""));
	return Number.isFinite(number) ? number : null;
}

export function profileColumns(table: Table): ColumnProfile[] {
	return table.headers.map((header, index) => {
		let filled = 0;
		let codes = 0;
		let numbers = 0;
		let text = 0;
		let postcodes = 0;
		let gridRefs = 0;
		let periods = 0;
		for (const row of table.rows) {
			const value = row[index]?.trim() ?? "";
			// A marker stands in for a number, so it counts against nothing.
			if (!value || isSuppressionMarker(value)) continue;
			filled++;
			if (PERIOD.test(value)) periods++;
			if (CODE_LIKE.test(value)) codes++;
			else if (parseNumber(value) !== null) numbers++;
			else if (/[A-Za-z]/.test(value)) {
				text++;
				if (postcodeKey(value)) postcodes++;
				else if (gridRefKey(value)) gridRefs++;
			}
		}
		const share = (count: number) => (filled ? count / filled : 0);
		return {
			index,
			header,
			filled,
			codeShare: share(codes),
			numberShare: share(numbers),
			textShare: share(text),
			postcodeShare: share(postcodes),
			gridRefShare: share(gridRefs),
			periodShare: share(periods),
		};
	});
}

/** Words a header holds, lower case: "Latitude (WGS84)" is latitude, wgs84. */
const headerWords = (header: string) =>
	header
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

const LATITUDE = /^lat(itude)?$/;
const LONGITUDE = /^(lon|lng|long|longitude)$/;
const EASTING = /^(eastings?|oseast1m)$/;
const NORTHING = /^(northings?|osnrth1m)$/;
const GRID_REF_HEADER = /grid|osgr|^ngr$|^gr$/;

/** Longitude and latitude, easting and northing, or a grid reference. */
function detectCoordinates(
	profiles: ColumnProfile[],
): CoordinateColumns | null {
	const numeric = (pattern: RegExp) =>
		profiles.find(
			(column) =>
				column.filled > 0 &&
				column.numberShare >= NUMBER_SHARE &&
				headerWords(column.header).some((word) => pattern.test(word)),
		);
	const lng = numeric(LONGITUDE);
	const lat = numeric(LATITUDE);
	if (lng && lat && lng !== lat)
		return { mode: "lngLat", x: lng.index, y: lat.index };
	const east = numeric(EASTING);
	const north = numeric(NORTHING);
	if (east && north && east !== north)
		return { mode: "eastingNorthing", x: east.index, y: north.index };
	const grid = profiles
		.filter(
			(column) =>
				column.gridRefShare >= NUMBER_SHARE ||
				(column.gridRefShare >= CODE_SHARE &&
					headerWords(column.header).some((word) =>
						GRID_REF_HEADER.test(word),
					)),
		)
		.sort((a, b) => b.gridRefShare - a.gridRefShare)[0];
	return grid ? { mode: "gridRef", x: grid.index } : null;
}

export function detectColumns(table: Table): Detection {
	const profiles = profileColumns(table);
	const coordinates = detectCoordinates(profiles);
	const coordinateColumns = coordinates ? [coordinates.x, coordinates.y] : [];

	const codeColumn = profiles
		.filter((column) => column.codeShare >= CODE_SHARE)
		.sort(
			(a, b) =>
				b.codeShare - a.codeShare ||
				Number(NAME_HEADER.test(b.header)) -
					Number(NAME_HEADER.test(a.header)),
		)[0];

	const postcodeColumn = profiles
		.filter((column) => column.postcodeShare >= CODE_SHARE)
		.sort((a, b) => b.postcodeShare - a.postcodeShare)[0];

	const textColumns = profiles.filter(
		(column) =>
			column.textShare >= 0.8 &&
			column.filled > 0 &&
			column.index !== postcodeColumn?.index,
	);
	const nameColumn =
		textColumns.find((column) => NAME_HEADER.test(column.header)) ??
		// Beside locations, other text is more likely people or notes.
		(postcodeColumn || coordinates ? undefined : textColumns[0]);

	const area = codeColumn ?? nameColumn ?? null;
	const kind = codeColumn ? "code" : nameColumn ? "name" : null;

	const parentHeader =
		kind === "name" && area
			? guessParentColumn(table.headers, area.header)
			: undefined;
	const parent = parentHeader ? table.headers.indexOf(parentHeader) : -1;

	// Bare years read as numbers too, so they need a header that says so.
	const period = profiles
		.filter(
			(column) =>
				column.index !== area?.index &&
				column.filled > 0 &&
				column.periodShare >= NUMBER_SHARE &&
				(column.numberShare < NUMBER_SHARE ||
					headerWords(column.header).some((word) =>
						PERIOD_WORD.test(word),
					)),
		)
		.sort((a, b) => b.periodShare - a.periodShare)[0];

	const values = profiles
		.filter(
			(column) =>
				column.index !== area?.index &&
				column.index !== period?.index &&
				!coordinateColumns.includes(column.index) &&
				column.filled > 0 &&
				column.numberShare >= NUMBER_SHARE &&
				!NOT_A_VALUE_HEADER.test(column.header.trim()),
		)
		.map((column) => column.index);

	return {
		area: area?.index ?? null,
		kind,
		parent: parent >= 0 ? parent : null,
		values,
		postcode: postcodeColumn?.index ?? null,
		coordinates,
		period: period?.index ?? null,
	};
}

/** Whether a column, once chosen, holds codes rather than names. */
export function columnKind(table: Table, index: number): "code" | "name" {
	const profile = profileColumns(table)[index];
	return profile && profile.codeShare >= CODE_SHARE ? "code" : "name";
}
