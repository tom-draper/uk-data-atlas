/** The number in a cell's text, once the separators in `strip` are removed. */
const required = (val: unknown, strip: RegExp): number => {
	const text = String(val ?? "")
		.replace(strip, "")
		.trim();
	const parsed = text === "" ? NaN : Number(text);
	if (!Number.isFinite(parsed))
		throw new Error(`Expected a number, found ${JSON.stringify(val)}`);
	return parsed;
};

/**
 * Reads a cell that must hold a number. A blank or unreadable cell throws
 * rather than becoming a 0 that nobody published: read a cell the source may
 * leave out with `parseNullableNum`.
 */
export const parseNum = (val: unknown): number => required(val, /,/g);

/** `parseNum`, without any fraction. */
export const parseNumInt = (val: unknown): number => Math.trunc(parseNum(val));

/** `parseNum` for a cell that may end in a percent sign. */
export const parsePct = (val: unknown): number => required(val, /%/g);

export const parseNullableInt = (val: unknown): number | null => {
	if (val === null || val === undefined || val === "") return null;
	const parsed = parseInt(String(val).replace(/,/g, "").trim(), 10);
	return isNaN(parsed) ? null : parsed;
};

export const parseNullableNum = (val: unknown): number | null => {
	if (val === null || val === undefined || val === "") return null;
	const s = String(val).trim();
	// Statistical suppression markers used in ONS/govt datasets
	if (s === "x" || s === ".." || s === ":" || s === "-") return null;
	const parsed = Number(s.replace(/,/g, ""));
	return isNaN(parsed) ? null : parsed;
};
