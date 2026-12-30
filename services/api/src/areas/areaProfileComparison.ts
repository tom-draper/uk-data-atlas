import {
	invalidQuery,
	type ApiResponse,
	type RequestBody,
} from "../runtime/index.ts";

/** The longest place a profile is compared with, as its value route reads one. */
const MAX_COMPARE_TO_LENGTH = 200;

/**
 * The place named by the body's compareTo, null when there is none. It is
 * read as the value route reads its place: a code, a name or a location id.
 */
export const readCompareTo = (
	body: RequestBody | undefined,
): string | null | ApiResponse => {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body?.text ?? "");
	} catch {
		return null;
	}
	if (
		typeof parsed !== "object" ||
		parsed === null ||
		!("compareTo" in parsed)
	)
		return null;
	const { compareTo } = parsed as { compareTo: unknown };
	const place = typeof compareTo === "string" ? compareTo.trim() : "";
	if (!place || place.length > MAX_COMPARE_TO_LENGTH)
		return invalidQuery(
			`compareTo must name one place in at most ${MAX_COMPARE_TO_LENGTH} characters, such as a code, a name or a location id.`,
		);
	return place;
};

type Benchmark = {
	data: {
		answer: { value: number; period: string };
		place: { place: string; name: string };
		method: string;
		via?: string;
	};
};

/**
 * The same measure for the same period in the benchmark place, as its value
 * route answers it, with the area's value set against it. The request names the
 * area's own members and dataset: left out, the benchmark's geography could
 * choose others. A benchmark the value route refuses is refused here alone; the
 * area's value still stands.
 */
export const compareWithBenchmark = ({
	dispatch,
	series,
	compareTo,
	period,
	value,
}: {
	dispatch: (url: string) => ApiResponse;
	series: {
		publicId: string;
		dimensions: Record<string, string>;
		datasetId?: string;
	};
	compareTo: string;
	period: string;
	value: number;
}) => {
	const query = new URLSearchParams({
		place: compareTo,
		period,
		...series.dimensions,
		...(series.datasetId ? { datasetId: series.datasetId } : {}),
	});
	const response = dispatch(
		`/v1/data/${encodeURIComponent(series.publicId)}/value?${query}`,
	);
	if (response.status !== 200) {
		const body = response.body as { code?: unknown; detail?: unknown };
		return {
			status: "refused" as const,
			code:
				typeof body.code === "string"
					? body.code
					: response.status === 404
						? "unknown_place"
						: "benchmark_unavailable",
			detail:
				typeof body.detail === "string"
					? body.detail
					: "The benchmark could not be read.",
		};
	}
	const { answer, place, method, via } = (response.body as Benchmark).data;
	return {
		status: "answered" as const,
		place: place.place,
		name: place.name,
		value: answer.value,
		period: answer.period,
		method,
		...(via ? { via } : {}),
		difference: value - answer.value,
		ratio: answer.value === 0 ? null : value / answer.value,
	};
};
