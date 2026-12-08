/**
 * A region chunk holds thousands of records with the same fields, and as JSON
 * each record spells out every field name, and often its own code a second
 * time. Written as columns, an edition lists its codes once and each field once,
 * with one array of values per field. A field that always equals the record's
 * code is not written at all. JSON.parse also builds a few large arrays much
 * faster than many small objects.
 *
 * Only an edition whose records are all objects with the same fields in the
 * same order is written as columns, so decoding gives back exactly the objects
 * that were encoded. Any other edition stays as it is.
 */

/** Set on an edition in place of `data` when its records are columns. */
export const DATA_COLUMNS_KEY = "dataColumns";

type JsonObject = Record<string, unknown>;

export type DataColumns = {
	/** The record codes, in the order of the original `data` keys. */
	codes: string[];
	/** Every field of a record, in order. */
	fields: string[];
	/** The fields whose value is the record's own code, and so not written. */
	keyFields: string[];
	/** One array per field that is not a key field, aligned with `codes`. */
	values: unknown[][];
};

const isRecord = (value: unknown): value is JsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isDataColumns = (value: unknown): value is DataColumns =>
	isRecord(value) &&
	Array.isArray(value.codes) &&
	Array.isArray(value.fields) &&
	Array.isArray(value.keyFields) &&
	Array.isArray(value.values);

/** The records as columns, or undefined when they cannot round trip. */
const toColumns = (data: JsonObject): DataColumns | undefined => {
	const codes = Object.keys(data);
	const first = data[codes[0]!];
	if (!isRecord(first)) return undefined;
	const fields = Object.keys(first);
	if (fields.length === 0) return undefined;
	const keyFields = new Set(fields);
	for (const code of codes) {
		const record = data[code];
		if (!isRecord(record)) return undefined;
		const keys = Object.keys(record);
		if (
			keys.length !== fields.length ||
			keys.some((key, index) => key !== fields[index])
		)
			return undefined;
		for (const field of keyFields)
			if (record[field] !== code) keyFields.delete(field);
	}
	return {
		codes,
		fields,
		keyFields: [...keyFields],
		values: fields
			.filter((field) => !keyFields.has(field))
			.map((field) =>
				codes.map((code) => (data[code] as JsonObject)[field]),
			),
	};
};

const toRecords = ({ codes, fields, keyFields, values }: DataColumns) => {
	const keys = new Set(keyFields);
	const columns: (unknown[] | undefined)[] = [];
	let next = 0;
	for (const field of fields)
		columns.push(keys.has(field) ? undefined : values[next++]);
	const data: JsonObject = {};
	codes.forEach((code, row) => {
		const record: JsonObject = {};
		fields.forEach((field, column) => {
			const values = columns[column];
			record[field] = values ? values[row] : code;
		});
		data[code] = record;
	});
	return data;
};

/** The edition with one key swapped for another, in the same position. */
const replaceKey = (
	edition: JsonObject,
	from: string,
	to: string,
	value: unknown,
): JsonObject =>
	Object.fromEntries(
		Object.entries(edition).map(([key, existing]) =>
			key === from ? [to, value] : [key, existing],
		),
	);

const mapEditions = (
	payload: unknown,
	convert: (edition: JsonObject) => JsonObject,
): unknown =>
	isRecord(payload)
		? Object.fromEntries(
				Object.entries(payload).map(([id, edition]) => [
					id,
					isRecord(edition) ? convert(edition) : edition,
				]),
			)
		: payload;

/** The payload with each edition's records written as columns, where exact. */
export const encodeDataColumns = (payload: unknown) =>
	mapEditions(payload, (edition) => {
		if (!isRecord(edition.data) || DATA_COLUMNS_KEY in edition)
			return edition;
		const columns = toColumns(edition.data);
		return columns
			? replaceKey(edition, "data", DATA_COLUMNS_KEY, columns)
			: edition;
	});

/**
 * The payload with each edition's columns expanded to `data` again. A payload
 * with no columns, including one already decoded, passes through unchanged.
 */
export const decodeDataColumns = (payload: unknown) =>
	mapEditions(payload, (edition) => {
		const columns = edition[DATA_COLUMNS_KEY];
		return isDataColumns(columns)
			? replaceKey(edition, DATA_COLUMNS_KEY, "data", toRecords(columns))
			: edition;
	});
