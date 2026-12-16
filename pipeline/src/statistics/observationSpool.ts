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

const WIDTH = 9;
const ROWS_PER_BUFFER = 1024;

function dictionary<T extends string>() {
	const values: T[] = [];
	const indexes = new Map<T, number>();
	return {
		values,
		index(value: T) {
			let index = indexes.get(value);
			if (index === undefined) {
				index = values.length;
				values.push(value);
				indexes.set(value, index);
			}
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
			const data = new Float64Array(WIDTH * ROWS_PER_BUFFER);
			const bytes = Buffer.from(data.buffer);
			const codes = dictionary<string>();
			const periods = dictionary<string>();
			const statuses = dictionary<Status>();
			const categories = dictionary<string>();
			let rows = 0;
			let offset = 0;

			const flush = () => {
				const length = offset * Float64Array.BYTES_PER_ELEMENT;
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
				offset = 0;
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
					data[offset++] = series;
					data[offset++] = codes.index(code);
					data[offset++] = periods.index(period);
					data[offset++] = value ?? NaN;
					data[offset++] = lower ?? 0;
					data[offset++] = upper ?? 0;
					data[offset++] =
						status == null ? -1 : statuses.index(status);
					data[offset++] =
						category === undefined
							? -1
							: categories.index(category);
					data[offset++] =
						Number(lower != null) | (Number(upper != null) << 1);
					rows++;
					if (offset === data.length) flush();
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
						const data = new Float64Array(WIDTH * ROWS_PER_BUFFER);
						const bytes = Buffer.from(data.buffer);
						const reader = openSync(path, "r");
						try {
							for (
								let start = 0;
								start < rows;
								start += ROWS_PER_BUFFER
							) {
								const count = Math.min(
									ROWS_PER_BUFFER,
									rows - start,
								);
								const length =
									count *
									WIDTH *
									Float64Array.BYTES_PER_ELEMENT;
								let read = 0;
								while (read < length) {
									const chunk = readSync(
										reader,
										bytes,
										read,
										length - read,
										null,
									);
									if (chunk === 0)
										throw new Error(
											`Incomplete observation spool for ${dataset}`,
										);
									read += chunk;
								}
								for (
									let at = 0;
									at < count * WIDTH;
									at += WIDTH
								) {
									const value = data[at + 3]!;
									const bounds = data[at + 8]!;
									yield {
										series: data[at]!,
										code: codeValues[data[at + 1]!]!,
										period: periodValues[data[at + 2]!]!,
										value: Number.isNaN(value)
											? null
											: value,
										lower:
											bounds & 1
												? data[at + 4]!
												: undefined,
										upper:
											bounds & 2
												? data[at + 5]!
												: undefined,
										status: statusValues[data[at + 6]!],
										category: categoryValues[data[at + 7]!],
									};
								}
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
