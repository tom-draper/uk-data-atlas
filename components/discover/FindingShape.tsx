import { ChartLines } from "@/components/charts/LineChart";
import { RankedShape } from "@/components/charts/RankedShape";
import type { FindingChart } from "@/lib/discover/findings";

/** A finding's chart alone, small enough to sit beside its title. */
export function FindingShape({ chart }: { chart: FindingChart }) {
	return "items" in chart ? (
		<RankedShape chart={chart} />
	) : (
		<ChartLines chart={chart} />
	);
}
