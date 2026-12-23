import { shareCard } from "@/lib/atlas/shareCard";
import { chartPaths, chartScale, roundedFigure } from "@/lib/charts/lineChart";
import type { Finding } from "@/lib/discover/findings";

const PLOT = { width: 880, height: 268 };

/** The image shown when a finding is shared: its title and its chart. */
export function findingCard({ title, chart }: Finding) {
	const { x, y } = chartScale(chart);
	const last = chart.points.at(-1)!;
	const across = (at: number) => (x(at) * PLOT.width) / 100;
	const down = (value: number) => (y(value) * PLOT.height) / 100;
	const label = { position: "absolute", fontSize: 22 } as const;
	return shareCard({
		title,
		footer: `${chart.title}  ·  ukdataatlas.com`,
		picture: (
			<div
				style={{
					display: "flex",
					position: "relative",
					width: PLOT.width,
					height: PLOT.height + 30,
					marginLeft: 44,
				}}
			>
				<svg
					width={PLOT.width}
					height={PLOT.height}
					viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
				>
					{chart.band && (
						<rect
							x={across(chart.band.from)}
							width={
								across(chart.band.to) - across(chart.band.from)
							}
							y={0}
							height={PLOT.height}
							fill="#dcdfe3"
						/>
					)}
					{chart.ticks.map((tick) => (
						<path
							key={tick}
							d={`M0,${down(tick)}H${PLOT.width}`}
							stroke="#d5d8dc"
							strokeWidth={1}
						/>
					))}
					{chart.event && (
						<path
							d={`M${across(chart.event.at)},0V${PLOT.height}`}
							stroke="#64748b"
							strokeWidth={2}
							strokeDasharray="6 6"
						/>
					)}
					{chartPaths(chart, PLOT).map(({ name, color, d }) => (
						<path
							key={name}
							d={d}
							fill="none"
							stroke={color}
							strokeWidth={6}
							strokeLinejoin="round"
							strokeLinecap="round"
						/>
					))}
				</svg>
				{chart.ticks.map((tick) => (
					<div
						key={tick}
						style={{
							...label,
							left: -44,
							top: down(tick) - 14,
							color: "#64748b",
						}}
					>
						{String(tick)}
					</div>
				))}
				{chart.years.map((year) => (
					<div
						key={year}
						style={{
							...label,
							left: across(year) - 25,
							top: PLOT.height + 6,
							color: "#64748b",
						}}
					>
						{String(year)}
					</div>
				))}
				{chart.event && (
					<div
						style={{
							...label,
							right: PLOT.width - across(chart.event.at) + 12,
							bottom: 40,
							color: "#334155",
						}}
					>
						{chart.event.label}
					</div>
				)}
				{chart.series.map(({ name }, index) => (
					<div
						key={name}
						style={{
							position: "absolute",
							left: PLOT.width + 14,
							top: down(last.values[index]!) - 20,
							display: "flex",
							fontSize: 28,
							color: "#475569",
						}}
					>
						{name}
						<span
							style={{
								marginLeft: 8,
								fontWeight: 700,
								color: "#0f172a",
							}}
						>
							{roundedFigure(last.values[index]!, chart.digits)}
						</span>
					</div>
				))}
			</div>
		),
	});
}
