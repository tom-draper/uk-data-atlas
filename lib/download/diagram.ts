import type { SchemaGroup, SchemaTable, SchemaTableSummary } from "./schema";

/** The map of how the main tables join, on the download page. */

/** One table pointing at another, by one or more foreign keys. */
export interface TableLink {
	from: string;
	to: string;
	columns: string[];
}

/** The column a group starts at, and its tables row by row. */
interface Zone {
	group: SchemaGroup;
	column: number;
	tables: (string | null)[][];
}

/**
 * Placed by hand so that joined tables are near each other. Each group goes
 * under the ones before it that share its columns. A table missing from here
 * still shows, in rows added at the bottom.
 */
const ZONES: readonly Zone[] = [
	{
		group: "Sources and licences",
		column: 0,
		tables: [["licence", "source_licence", "source"]],
	},
	{
		group: "Statistics",
		column: 0,
		tables: [
			["unit", "measure_conversion", "dataset"],
			["universe", "measure", "series_conversion"],
			["dimension", "measure_break", "series"],
			["dimension_member", "series_member", "series_coverage"],
			["status", "observation", "period"],
			[null, "area_period_change", null],
		],
	},
	{
		group: "Areas and boundaries",
		column: 3,
		tables: [
			["place_location", "place", "place_member"],
			["geography", "area", "area_location"],
			["area_release", "area_version", "area_change_member"],
			["area_relationship", "area_change_extent", "area_change_event"],
			["area_change_extent_pair", "area_change_span", null],
		],
	},
	{
		group: "Crosswalks",
		column: 3,
		tables: [
			["crosswalk_edge", "crosswalk", "crosswalk_weight"],
			["crosswalk_chain_edge", "crosswalk_chain", "weight_basis"],
		],
	},
	{
		group: "Elections",
		column: 0,
		tables: [["candidacy", "contest", "election", "party"]],
	},
	{
		group: "Postcodes",
		column: 4,
		tables: [["postcode_area_set", "postcode"]],
	},
];

const COLUMNS = 6;
export const BOX = { width: 204, header: 46, key: 19, bottom: 8 };
const GAP = { x: 76, y: 30 };
const PITCH = BOX.width + GAP.x;
const ZONE_PAD = { x: 18, top: 38, bottom: 18 };
/** Space between the zones of one column. */
const ZONE_GAP = 22;
/** Keys listed in a box before the rest are counted. */
const SHOWN_KEYS = 6;

export interface DiagramBox {
	name: string;
	group: SchemaGroup;
	rows: number;
	x: number;
	y: number;
	height: number;
	/** The columns that identify a row or join to another table. */
	keys: { name: string; primary: boolean }[];
	moreKeys: number;
}

export interface DiagramZone {
	group: SchemaGroup;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Diagram {
	width: number;
	height: number;
	boxes: DiagramBox[];
	zones: DiagramZone[];
	links: TableLink[];
}

/** Tables on the map: the ones a reader queries, not the supporting detail. */
const isMain = ({ kind, group }: SchemaTableSummary) =>
	kind === "table" &&
	group !== "Supporting detail" &&
	group !== "Built-in documentation";

/** The keys of each table, one link per pair of tables. */
export const linksOf = (tables: readonly SchemaTable[]): TableLink[] =>
	tables.flatMap(({ name, columns }) => {
		const byTarget = new Map<string, string[]>();
		for (const { name: column, references } of columns)
			if (references && references.table !== name)
				byTarget.set(references.table, [
					...(byTarget.get(references.table) ?? []),
					column,
				]);
		return [...byTarget].map(([to, keys]) => ({
			from: name,
			to,
			columns: keys,
		}));
	});

export const buildDiagram = (tables: readonly SchemaTable[]): Diagram => {
	const main = new Map(
		tables.filter(isMain).map((table) => [table.name, table]),
	);
	const boxes = new Map<string, DiagramBox>();

	/** Adds one row of tables and returns the height of the tallest. */
	const placeRow = (
		names: readonly (string | null)[],
		column: number,
		y: number,
	): number => {
		let tallest = 0;
		names.forEach((name, i) => {
			const table = name && main.get(name);
			if (!table) return;
			const keys = table.columns
				.filter(
					({ primaryKey, references }) =>
						primaryKey ||
						(references && main.has(references.table)),
				)
				.map((key) => ({ name: key.name, primary: key.primaryKey }));
			const moreKeys = Math.max(0, keys.length - SHOWN_KEYS);
			const lines = Math.min(keys.length, SHOWN_KEYS) + (moreKeys && 1);
			const height = BOX.header + lines * BOX.key + BOX.bottom;
			tallest = Math.max(tallest, height);
			boxes.set(table.name, {
				name: table.name,
				group: table.group,
				rows: table.rows ?? 0,
				x: ZONE_PAD.x + (column + i) * PITCH,
				y,
				height,
				keys: keys.slice(0, SHOWN_KEYS),
				moreKeys,
			});
		});
		return tallest;
	};
	const placeRows = (
		rows: readonly (readonly (string | null)[])[],
		column: number,
		top: number,
	): number => {
		let y = top;
		for (const names of rows) {
			const height = placeRow(names, column, y);
			if (height) y += height + GAP.y;
		}
		return y - GAP.y;
	};

	/** How far down each column is filled. */
	const filled = Array<number>(COLUMNS).fill(0);
	const zones: DiagramZone[] = [];
	for (const { group, column, tables: rows } of ZONES) {
		if (!rows.flat().some((name) => name && main.has(name))) continue;
		const wide = Math.max(...rows.map((names) => names.length));
		const y = Math.max(...filled.slice(column, column + wide));
		const bottom =
			placeRows(rows, column, y + ZONE_PAD.top) + ZONE_PAD.bottom;
		filled.fill(bottom + ZONE_GAP, column, column + wide);
		zones.push({
			group,
			x: column * PITCH,
			y,
			width: (wide - 1) * PITCH + BOX.width + 2 * ZONE_PAD.x,
			height: bottom - y,
		});
	}

	const unplaced = [...main.keys()].filter((name) => !boxes.has(name));
	let height = Math.max(...filled) - ZONE_GAP;
	if (unplaced.length > 0) {
		const rows = Array.from(
			{ length: Math.ceil(unplaced.length / COLUMNS) },
			(_, i) => unplaced.slice(i * COLUMNS, (i + 1) * COLUMNS),
		);
		height = placeRows(rows, 0, Math.max(...filled)) + ZONE_PAD.bottom;
	}
	return {
		width: (COLUMNS - 1) * PITCH + BOX.width + 2 * ZONE_PAD.x,
		height,
		boxes: [...boxes.values()],
		zones,
		links: linksOf(tables).filter(
			({ from, to }) => boxes.has(from) && boxes.has(to),
		),
	};
};

/**
 * A curve from the joining column of one box to the title of another, leaving
 * from the sides that face each other.
 */
export const linkPath = (
	from: DiagramBox,
	to: DiagramBox,
	column: string,
): string => {
	const key = from.keys.findIndex(({ name }) => name === column);
	const line = key === -1 ? from.keys.length : key;
	const y1 = from.y + BOX.header + (line + 0.5) * BOX.key;
	const y2 = to.y + BOX.header / 2;
	const right = to.x >= from.x + BOX.width;
	const left = to.x + BOX.width <= from.x;
	const x1 = from.x + (left ? 0 : BOX.width);
	const x2 = to.x + (right ? 0 : BOX.width);
	if (!left && !right) {
		// One above the other: go round the side.
		const out = Math.max(x1, x2) + GAP.x * 0.6;
		return `M${x1} ${y1}C${out} ${y1} ${out} ${y2} ${x2} ${y2}`;
	}
	const bend = (right ? 1 : -1) * Math.max(32, Math.abs(x2 - x1) / 2);
	return `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
};

/** How the map is moved and scaled inside its frame. */
export interface View {
	x: number;
	y: number;
	scale: number;
}

interface Size {
	width: number;
	height: number;
}

const SCALE = { min: 0.25, max: 1.6 };

/** Keeps the middle of the frame over the map, so it can't be lost. */
export const clampView = (view: View, frame: Size, map: Size): View => {
	const scale = Math.min(SCALE.max, Math.max(SCALE.min, view.scale));
	const within = (offset: number, middle: number, length: number) =>
		Math.min(middle, Math.max(middle - length * scale, offset));
	return {
		scale,
		x: within(view.x, frame.width / 2, map.width),
		y: within(view.y, frame.height / 2, map.height),
	};
};

/** Scales the map, holding still the point of it under `at`. */
export const zoomView = (
	view: View,
	factor: number,
	at: { x: number; y: number },
): View => {
	const scale = Math.min(SCALE.max, Math.max(SCALE.min, view.scale * factor));
	const ratio = scale / view.scale;
	return {
		scale,
		x: at.x - (at.x - view.x) * ratio,
		y: at.y - (at.y - view.y) * ratio,
	};
};

/** The whole map, as large as the frame allows. */
export const fitView = (frame: Size, map: Size): View => {
	const scale =
		0.97 * Math.min(frame.width / map.width, frame.height / map.height);
	return {
		scale,
		x: (frame.width - map.width * scale) / 2,
		y: (frame.height - map.height * scale) / 2,
	};
};

/** One table in the middle of the frame. */
export const centreView = (
	box: DiagramBox,
	scale: number,
	frame: Size,
): View => ({
	scale,
	x: frame.width / 2 - (box.x + BOX.width / 2) * scale,
	y: frame.height / 2 - (box.y + box.height / 2) * scale,
});
