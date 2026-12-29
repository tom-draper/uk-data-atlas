"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
	ArrowDown,
	KeyRound,
	Maximize,
	Minus,
	Plus,
	RotateCcw,
} from "lucide-react";
import { paperCard } from "@/lib/docs/theme";
import {
	BOX,
	centreView,
	clampView,
	type Diagram,
	type DiagramBox,
	fitView,
	linkPath,
	type View,
	zoomView,
} from "@/lib/download/diagram";
import type { SchemaGroup } from "@/lib/download/schema";

/** Each zone is also titled, so the colour is never the only sign. */
const ACCENT: Partial<Record<SchemaGroup, string>> = {
	Statistics: "#0284c7",
	"Areas and boundaries": "#059669",
	Crosswalks: "#7c3aed",
	Postcodes: "#db2777",
	Elections: "#dc2626",
	"Sources and licences": "#64748b",
};

/** Links the active table makes, and links other tables make to it. */
const OUT = "#0ea5e9";
const IN = "#f59e0b";

const plural = (n: number, word: string) =>
	`${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;

/** The map opens on its top corner, large enough to read. */
const START: View = { x: 14, y: 14, scale: 0.8 };
const ZOOM_STEP = 1.3;
/** Pointer travel, in pixels, that turns a click into a drag. */
const DRAG_FROM = 4;
const ARROW_STEP = 80;
const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [ARROW_STEP, 0],
	ArrowRight: [-ARROW_STEP, 0],
	ArrowUp: [0, ARROW_STEP],
	ArrowDown: [0, -ARROW_STEP],
};

type Point = { x: number; y: number };

const focusRing =
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600";

/**
 * The main tables and their foreign keys, on a canvas to drag and zoom. Each
 * table can be dragged too. Pointing at a table, or picking it, brings forward
 * the tables it joins to and marks the joining columns.
 */
export default function SchemaDiagram({
	diagram,
	selected,
	onSelect,
	onDetails,
}: {
	diagram: Diagram;
	selected: string;
	onSelect: (name: string) => void;
	/** Takes the reader to the columns of the picked table. */
	onDetails: () => void;
}) {
	const [hovered, setHovered] = useState<string | null>(null);
	const [moved, setMoved] = useState<ReadonlyMap<string, Point>>(new Map());
	const boxes = new Map(
		diagram.boxes.map((box) => [
			box.name,
			{ ...box, ...moved.get(box.name) },
		]),
	);
	const active = boxes.get(hovered ?? selected);
	const out = diagram.links.filter(({ from }) => from === active?.name);
	const into = diagram.links.filter(({ to }) => to === active?.name);
	const joined = new Map([
		...into.map(({ from }) => [from, IN] as const),
		...out.map(({ to }) => [to, OUT] as const),
	]);
	/** The joining columns, as "table.column", and the colour of their line. */
	const joining = new Map(
		[...into, ...out].flatMap(({ from, columns }) =>
			columns.map(
				(column) =>
					[
						`${from}.${column}`,
						from === active?.name ? OUT : IN,
					] as const,
			),
		),
	);

	// The view is written straight to the page, so moving the map doesn't draw
	// every table again.
	const frame = useRef<HTMLDivElement>(null);
	const map = useRef<HTMLDivElement>(null);
	const view = useRef<View>(START);
	const pointers = useRef(new Map<number, Point>());
	const drag = useRef<{ start: Point; table: string | null; on: boolean }>(
		null,
	);

	const show = (next: View, glide = false) => {
		if (!frame.current || !map.current) return;
		const { clientWidth: width, clientHeight: height } = frame.current;
		const { x, y, scale } = clampView(next, { width, height }, diagram);
		view.current = { x, y, scale };
		map.current.style.transition = glide ? "transform 300ms ease" : "none";
		map.current.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
	};
	const frameSize = () => ({
		width: frame.current?.clientWidth ?? 0,
		height: frame.current?.clientHeight ?? 0,
	});
	const zoom = (factor: number) => {
		const { width, height } = frameSize();
		const middle = { x: width / 2, y: height / 2 };
		show(zoomView(view.current, factor, middle), true);
	};
	/** Moves to a table, unless it is already in the frame. */
	const reveal = (box: DiagramBox) => {
		const { x, y, scale } = view.current;
		const { width, height } = frameSize();
		const left = x + box.x * scale;
		const top = y + box.y * scale;
		if (
			left < 0 ||
			top < 0 ||
			left + BOX.width * scale > width ||
			top + box.height * scale > height
		)
			show(centreView(box, Math.max(scale, 0.6), frameSize()), true);
	};

	useEffect(() => {
		show(START);
	}, []);

	// Only a new pick moves the map, not a table being dragged.
	useEffect(() => {
		const box = boxes.get(selected);
		if (box) reveal(box);
	}, [selected]);

	useEffect(() => {
		const element = frame.current;
		if (!element) return;
		// A plain wheel still scrolls the page. A trackpad pinch arrives here
		// as a wheel with ctrl held.
		const onWheel = (event: WheelEvent) => {
			if (!event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			const { left, top } = element.getBoundingClientRect();
			const delta = Math.max(-40, Math.min(40, event.deltaY));
			show(
				zoomView(view.current, Math.exp(-delta * 0.008), {
					x: event.clientX - left,
					y: event.clientY - top,
				}),
			);
		};
		element.addEventListener("wheel", onWheel, { passive: false });
		return () => element.removeEventListener("wheel", onWheel);
	});

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		const at = { x: event.clientX, y: event.clientY };
		if (event.isPrimary) pointers.current.clear();
		pointers.current.set(event.pointerId, at);
		const table = (event.target as Element).closest<HTMLElement>(
			"[data-table]",
		);
		drag.current = {
			start: at,
			table:
				pointers.current.size === 1
					? (table?.dataset.table ?? null)
					: null,
			on: pointers.current.size > 1,
		};
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const last = pointers.current.get(event.pointerId);
		const current = drag.current;
		if (!last || !current || !frame.current) return;
		const at = { x: event.clientX, y: event.clientY };
		if (!current.on) {
			const far = Math.hypot(
				at.x - current.start.x,
				at.y - current.start.y,
			);
			if (far < DRAG_FROM) return;
			current.on = true;
			frame.current.setPointerCapture(event.pointerId);
			frame.current.style.cursor = "grabbing";
		}
		pointers.current.set(event.pointerId, at);
		const { x, y, scale } = view.current;
		const by = { x: at.x - last.x, y: at.y - last.y };
		const other = [...pointers.current].find(
			([id]) => id !== event.pointerId,
		)?.[1];
		if (other) {
			const { left, top } = frame.current.getBoundingClientRect();
			const apart = (point: Point) =>
				Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
			show(
				zoomView(
					{ x: x + by.x / 2, y: y + by.y / 2, scale },
					apart(at) / apart(last),
					{
						x: (at.x + other.x) / 2 - left,
						y: (at.y + other.y) / 2 - top,
					},
				),
			);
		} else if (current.table) {
			const name = current.table;
			setMoved((before) => {
				const from =
					before.get(name) ??
					diagram.boxes.find((box) => box.name === name)!;
				return new Map(before).set(name, {
					x: from.x + by.x / scale,
					y: from.y + by.y / scale,
				});
			});
		} else show({ x: x + by.x, y: y + by.y, scale });
	};
	const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
		pointers.current.delete(event.pointerId);
		if (frame.current) frame.current.style.cursor = "";
	};

	const controls = [
		{ label: "Zoom in", Icon: Plus, act: () => zoom(ZOOM_STEP) },
		{ label: "Zoom out", Icon: Minus, act: () => zoom(1 / ZOOM_STEP) },
		{
			label: "Show every table",
			Icon: Maximize,
			act: () => show(fitView(frameSize(), diagram), true),
		},
		{
			label: "Put everything back",
			Icon: RotateCcw,
			act: () => {
				setMoved(new Map());
				show(START, true);
			},
		},
	];

	return (
		<div className="overflow-hidden rounded-xl" style={paperCard}>
			<div className="relative">
				<div
					ref={frame}
					role="group"
					aria-label="Map of the main tables. Drag to move, arrow keys also work."
					className="relative h-[60vh] max-h-[680px] min-h-[380px] cursor-grab touch-none overflow-clip select-none sm:h-[680px]"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerEnd}
					onPointerCancel={onPointerEnd}
					onClickCapture={(event) => {
						// The click that ends a drag doesn't pick a table.
						if (drag.current?.on && event.detail > 0)
							event.stopPropagation();
					}}
					onKeyDown={(event) => {
						const by = ARROWS[event.key];
						if (!by) return;
						event.preventDefault();
						const { x, y, scale } = view.current;
						show({ x: x + by[0], y: y + by[1], scale }, true);
					}}
				>
					<div
						ref={map}
						className="absolute top-0 left-0 origin-top-left motion-reduce:transition-none!"
						style={{ width: diagram.width, height: diagram.height }}
					>
						{diagram.zones.map(({ group, x, y, width, height }) => (
							<div
								key={group}
								className="absolute rounded-xl"
								style={{
									left: x,
									top: y,
									width,
									height,
									background: `color-mix(in srgb, ${ACCENT[group]} 7%, transparent)`,
								}}
							>
								<h3 className="flex items-center gap-2 px-[18px] pt-2.5 text-[14px] font-medium text-slate-600">
									<span
										aria-hidden
										className="h-2 w-2 rounded-full"
										style={{ background: ACCENT[group] }}
									/>
									{group}
								</h3>
							</div>
						))}
						<svg
							aria-hidden
							className="pointer-events-none absolute inset-0 overflow-visible text-slate-400"
							width={diagram.width}
							height={diagram.height}
							fill="none"
						>
							{diagram.links.map(({ from, to, columns }) => (
								<path
									key={`${from}-${to}`}
									d={linkPath(
										boxes.get(from)!,
										boxes.get(to)!,
										columns[0],
									)}
									stroke="currentColor"
									strokeWidth={1.25}
									strokeOpacity={active ? 0.2 : 0.6}
								/>
							))}
							{[...into, ...out].map(({ from, to, columns }) => (
								<path
									key={`${from}-${to}-active`}
									d={linkPath(
										boxes.get(from)!,
										boxes.get(to)!,
										columns[0],
									)}
									stroke={from === active?.name ? OUT : IN}
									strokeWidth={2.25}
								/>
							))}
						</svg>
						{[...boxes.values()].map((box) => {
							const { name, rows, x, y, height, keys } = box;
							const isActive = name === active?.name;
							const colour = joined.get(name);
							const faded = active && !isActive && !colour;
							return (
								<button
									key={name}
									type="button"
									data-table={name}
									aria-pressed={name === selected}
									onClick={() => onSelect(name)}
									onPointerEnter={(event) => {
										if (event.pointerType === "mouse")
											setHovered(name);
									}}
									onPointerLeave={() => setHovered(null)}
									onFocus={(event) => {
										if (
											!event.currentTarget.matches(
												":focus-visible",
											)
										)
											return;
										setHovered(name);
										reveal(box);
									}}
									onBlur={() => setHovered(null)}
									className={`absolute flex cursor-[inherit] flex-col overflow-hidden rounded-lg border bg-[var(--background)] text-left shadow-sm ${focusRing} ${isActive ? "border-slate-900" : "border-slate-900/[0.12]"}`}
									style={{
										left: x,
										top: y,
										width: BOX.width,
										height,
										zIndex: isActive
											? 2
											: moved.has(name)
												? 1
												: undefined,
										borderColor: isActive
											? undefined
											: colour,
									}}
								>
									<span
										className={`flex w-full shrink-0 flex-col justify-center px-3 ${isActive ? "bg-slate-900 text-white" : faded ? "bg-white/70 text-slate-500" : "bg-white text-slate-900"}`}
										style={{ height: BOX.header - 2 }}
									>
										<span className="truncate font-mono text-[13px] leading-[1.35]">
											{name}
										</span>
										<span
											className={`text-[11px] leading-[1.35] tabular-nums ${isActive ? "text-white/70" : "text-slate-500"}`}
										>
											{plural(rows, "row")}
										</span>
									</span>
									<span className="w-full flex-1 bg-white/50">
										{keys.map((key) => {
											const line = joining.get(
												`${name}.${key.name}`,
											);
											return (
												<span
													key={key.name}
													className={`flex items-center gap-1.5 px-3 font-mono text-[11px] ${line ? "text-slate-900" : "text-slate-500"}`}
													style={{
														height: BOX.key,
														background:
															line &&
															`color-mix(in srgb, ${line} 16%, transparent)`,
													}}
												>
													<span className="min-w-0 truncate">
														{key.name}
													</span>
													{key.primary && (
														<KeyRound
															aria-hidden
															className="h-2.5 w-2.5 shrink-0 text-amber-600"
														/>
													)}
												</span>
											);
										})}
										{box.moreKeys > 0 && (
											<span
												className="flex items-center px-3 text-[11px] text-slate-500"
												style={{ height: BOX.key }}
											>
												{box.moreKeys} more
											</span>
										)}
									</span>
								</button>
							);
						})}
					</div>
				</div>
				<div
					className="absolute top-3 right-3 grid overflow-hidden rounded-lg bg-[var(--background)]"
					style={paperCard}
				>
					{controls.map(({ label, Icon, act }) => (
						<button
							key={label}
							type="button"
							aria-label={label}
							title={label}
							onClick={act}
							className="cursor-pointer p-2.5 text-slate-600 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-600"
						>
							<Icon aria-hidden className="h-4 w-4" />
						</button>
					))}
				</div>
			</div>
			<div className="flex min-h-[46px] flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-900/[0.07] px-4 py-2.5 text-[13px] text-slate-600">
				{active ? (
					<>
						<span className="font-mono text-slate-900">
							{active.name}
						</span>
						{out.length > 0 && (
							<span className="flex items-center gap-1.5">
								<span
									aria-hidden
									className="h-0.5 w-4"
									style={{ background: OUT }}
								/>
								points to {plural(out.length, "table")}
							</span>
						)}
						{into.length > 0 && (
							<span className="flex items-center gap-1.5">
								<span
									aria-hidden
									className="h-0.5 w-4"
									style={{ background: IN }}
								/>
								used by {plural(into.length, "table")}
							</span>
						)}
					</>
				) : (
					<span>
						Drag to move around, or drag a table. Pick one to see
						what it joins to.
					</span>
				)}
				{boxes.has(selected) && (
					<button
						type="button"
						onClick={onDetails}
						className="ml-auto flex cursor-pointer items-center gap-1 rounded font-medium text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
					>
						See the columns of {selected}
						<ArrowDown aria-hidden className="h-3.5 w-3.5" />
					</button>
				)}
			</div>
		</div>
	);
}
