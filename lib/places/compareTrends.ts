import type { LineChartData } from "@/lib/charts/lineChart";
import type { PlaceTrendView } from "@/lib/places/trends";

/** The colour of each of two compared places, wherever the page draws them. */
export const PAIR_COLOURS = ["#257de0", "#f47230"] as const;

export type ComparedTrend = {
	key: string;
	chart: LineChartData;
	sources: PlaceTrendView["source"][];
	/** Whether some values were estimated onto today's boundaries. */
	estimated: boolean;
};

/** A period's year: the middle one of "2001-2003", else the first. */
function yearOf(period: string) {
	const years = /^(\d{4})-(\d{4})$/.exec(period);
	return years
		? (Number(years[1]) + Number(years[2])) / 2
		: Number(period.slice(0, 4));
}

/** Round values that hold the range, in whole steps of 1, 2 or 5. */
function ticksFor(values: number[]) {
	const [low, high] = [Math.min(...values), Math.max(...values)];
	const raw = Math.max((high - low) / 4, 1);
	const power = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 5, 10].find((m) => m * power >= raw)! * power;
	const from = Math.floor(low / step);
	const to = Math.max(Math.ceil(high / step), from + 1);
	return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

/** Up to six years to name along the chart, ending on the newest. */
function yearsFor(from: number, to: number) {
	const step = [1, 2, 5, 10].find((each) => (to - from) / each <= 5) ?? 20;
	const years: number[] = [];
	for (let year = to; year >= from; year -= step) years.unshift(year);
	return years;
}

/** Each series both places have, over the periods they share. */
export function compareTrends(
	names: readonly [string, string],
	a: PlaceTrendView[],
	b: PlaceTrendView[],
): ComparedTrend[] {
	return a.flatMap((view) => {
		const other = b.find(({ key }) => key === view.key);
		if (!other) return [];
		const theirs = new Map(
			other.area.points.map((point) => [point[0], point]),
		);
		const shared = view.area.points.flatMap((point) => {
			const match = theirs.get(point[0]);
			return match ? [[point, match] as const] : [];
		});
		if (shared.length < 2) return [];
		const points = shared.map(([mine, match]) => ({
			at: yearOf(mine[0]),
			name: view.periodName(mine[0]),
			values: [mine[1], match[1]],
		}));
		const { digits = 0, prefix, suffix } = view.written;
		// A word for a unit goes in the title, to keep the axis narrow.
		const unit = suffix?.startsWith(" ") ? suffix.trim() : undefined;
		return [
			{
				key: view.key,
				chart: {
					title: unit ? `${view.label} (${unit})` : view.label,
					periodLabel: "Period",
					points,
					series: names.map((name, index) => ({
						name,
						color: PAIR_COLOURS[index]!,
					})),
					digits,
					prefix,
					suffix: unit ? undefined : suffix,
					ticks: ticksFor(points.flatMap(({ values }) => values)),
					years: yearsFor(points[0]!.at, points.at(-1)!.at),
				},
				sources: [view.source, other.source].filter(
					({ url }, index, all) =>
						all.findIndex((source) => source.url === url) === index,
				),
				estimated: shared.some((pair) =>
					pair.some((point) => point[2] === 2),
				),
			},
		];
	});
}
