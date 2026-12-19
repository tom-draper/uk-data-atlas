import {
	closeSync,
	mkdtempSync,
	openSync,
	readSync,
	rmSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";
import type {
	StatisticsAssemblyOptions,
	StatisticsObservation,
} from "@uk-data-atlas/measures";

type RecordObservations = NonNullable<
	StatisticsAssemblyOptions["recordObservations"]
>;
type Status = NonNullable<StatisticsObservation["status"]>;

const ROWS_PER_BUFFER = 1024;
const MAX_WORDS_PER_ROW = 9;
const WORD_BYTES = Float64Array.BYTES_PER_ELEMENT;

const block = () => new Float64Array(1 + MAX_WORDS_PER_ROW * ROWS_PER_BUFFER);

function readBlock(
	reader: number,
	bytes: Buffer,
	from: number,
	end: number,
	dataset: string,
) {
	while (from < end) {
		const count = readSync(reader, bytes, from, end - from, null);
		if (count === 0)
			throw new Error(`Incomplete observation spool for ${dataset}`);
		from += count;
	}
}

function dictionary<T extends string>() {
	const values: T[] = [];
	const indexes = new Map<T, number>();
	let previous: T | undefined;
	let previousIndex = 0;
	return {
		values,
		index(value: T) {
			if (value === previous) return previousIndex;
			let index = indexes.get(value);
			if (index === undefined) {
				index = values.length;
				values.push(value);
				indexes.set(value, index);
			}
			previous = value;
			previousIndex = index;
			return index;
		},
	};
}

/** Keep the planned values on disk so insertion can replay them in source order. */
export function withObservationSpool<T>(
	directory: string,
	build: (record: RecordObservations) => T,
): T {
	const temporary = mkdtempSync(join(directory, ".atlas-observations-"));
	const openWriters = new Set<number>();
	let next = 0;

	try {
		return build((dataset) => {
			const path = join(temporary, String(next++));
			const writer = openSync(path, "wx");
			openWriters.add(writer);
			const data = block();
			const bytes = Buffer.from(data.buffer);
			const codes = dictionary<string>();
			const periods = dictionary<string>();
			const statuses = dictionary<Status>();
			const categories = dictionary<string>();
			let rows = 0;
			let offset = 1;

			const flush = () => {
				if (offset === 1) return;
				data[0] = offset;
				const length = offset * WORD_BYTES;
				let written = 0;
				while (written < length) {
					const chunk = writeSync(
						writer,
						bytes,
						written,
						length - written,
					);
					if (chunk === 0)
						throw new Error(
							`Cannot write observation spool for ${dataset}`,
						);
					written += chunk;
				}
				offset = 1;
			};
			return {
				write({
					series,
					code,
					period,
					value,
					lower,
					upper,
					status,
					category,
				}) {
					if (value !== null && !Number.isFinite(value))
						throw new Error(
							`Non-finite value for ${code} in dataset ${dataset}`,
						);
					const detailed =
						lower != null ||
						upper != null ||
						status != null ||
						category !== undefined;
					const codeIndex = codes.index(code);
					data[offset++] = series;
					// A negative code index marks the five additional fields.
					data[offset++] = detailed ? -1 - codeIndex : codeIndex;
					data[offset++] = periods.index(period);
					data[offset++] = value ?? NaN;
					if (detailed) {
						data[offset++] = lower ?? 0;
						data[offset++] = upper ?? 0;
						data[offset++] =
							status == null ? -1 : statuses.index(status);
						data[offset++] =
							category === undefined
								? -1
								: categories.index(category);
						data[offset++] =
							Number(lower != null) |
							(Number(upper != null) << 1);
					}
					rows++;
					if (rows % ROWS_PER_BUFFER === 0) flush();
				},
				finish() {
					flush();
					openWriters.delete(writer);
					closeSync(writer);
					const codeValues = codes.values;
					const periodValues = periods.values;
					const statusValues = statuses.values;
					const categoryValues = categories.values;
					return function* (): Generator<StatisticsObservation> {
						const data = block();
						const bytes = Buffer.from(data.buffer);
						const reader = openSync(path, "r");
						try {
							for (
								let start = 0;
								start < rows;
								start += ROWS_PER_BUFFER
							) {
								readBlock(
									reader,
									bytes,
									0,
									WORD_BYTES,
									dataset,
								);
								const words = data[0]!;
								const count = Math.min(
									ROWS_PER_BUFFER,
									rows - start,
								);
								if (
									!Number.isInteger(words) ||
									words < 1 + count * 4 ||
									words > 1 + count * MAX_WORDS_PER_ROW
								)
									throw new Error(
										`Invalid observation block for ${dataset}`,
									);
								readBlock(
									reader,
									bytes,
									WORD_BYTES,
									words * WORD_BYTES,
									dataset,
								);
								let at = 1;
								for (let row = 0; row < count; row++) {
									const series = data[at++]!;
									const codeIndex = data[at++]!;
									const period = periodValues[data[at++]!]!;
									const value = data[at++]!;
									let lower: number | undefined;
									let upper: number | undefined;
									let status: Status | undefined;
									let category: string | undefined;
									if (codeIndex < 0) {
										const bounds = data[at + 4]!;
										if (bounds & 1) lower = data[at]!;
										if (bounds & 2) upper = data[at + 1]!;
										status = statusValues[data[at + 2]!];
										category =
											categoryValues[data[at + 3]!];
										at += 5;
									}
									yield {
										series,
										code: codeValues[
											codeIndex < 0
												? -1 - codeIndex
												: codeIndex
										]!,
										period,
										value: Number.isNaN(value)
											? null
											: value,
										lower,
										upper,
										status,
										category,
									};
								}
								if (at !== words)
									throw new Error(
										`Invalid observation block for ${dataset}`,
									);
							}
						} finally {
							closeSync(reader);
						}
					};
				},
			};
		});
	} finally {
		for (const writer of openWriters) closeSync(writer);
		rmSync(temporary, { recursive: true, force: true });
	}
}
