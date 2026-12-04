import type { DisplayField } from "@uk-data-atlas/datasets";

/** A dotted path into a record, or null where any step is missing. */
export const read = (record: unknown, path: string): number | null => {
	let current: unknown = record;
	for (const key of path.split(".")) {
		if (current === null || typeof current !== "object") return null;
		current = (current as Record<string, unknown>)[key];
	}
	return typeof current === "number" ? current : null;
};

/** A measure's value in a record: a field, or one field as a percentage of another. */
export const valueOf = (
	record: unknown,
	field: DisplayField,
): number | null => {
	if (typeof field === "string") return read(record, field);
	if ("mean" in field) {
		const values = field.mean.map((path) => read(record, path));
		return values.some((value) => value === null)
			? null
			: (values as number[]).reduce((sum, value) => sum + value, 0) /
					values.length;
	}
	if ("apportion" in field) {
		const { amount, part, whole } = field.apportion;
		const total = read(record, amount);
		const portion = read(record, part);
		const all = read(record, whole);
		if (total === null || portion === null || all === null) return null;
		return all > 0 ? (total * portion) / all : portion === 0 ? 0 : null;
	}
	const of = read(record, field.share.of);
	const over = read(record, field.share.over);
	return of === null || !over ? null : (of / over) * 100;
};
