type Row = Record<string, unknown>;

const present = (value: unknown) =>
	value !== undefined && value !== null && value !== "";

/** The first of `keys` with a value in the row, trimmed; "" when none has one. */
export function pick(row: Row, ...keys: string[]): string {
	for (const key of keys) {
		const value = row[key];
		if (present(value)) return String(value).trim();
	}
	return "";
}

/**
 * The first value whose column name contains `substring`, trimmed, for headers
 * that vary in their wording. Runs of whitespace in a name count as one space.
 */
export function pickBySubstring(row: Row, substring: string): string {
	for (const [key, value] of Object.entries(row)) {
		if (key.replace(/\s+/g, " ").includes(substring) && present(value))
			return String(value).trim();
	}
	return "";
}
