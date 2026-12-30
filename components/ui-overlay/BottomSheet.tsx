"use client";
import {
	useEffect,
	useRef,
	useState,
	type MouseEvent,
	type PointerEvent,
	type ReactNode,
} from "react";
import GlassOverlays from "@/components/panels/GlassOverlays";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle } from "@/lib/ui/panelTheme";
import { isVerticalDrag, opensOnRelease } from "@/lib/ui/sheetDrag";

/**
 * A sheet at the foot of its container that is dragged or tapped open. `peek`
 * always shows, and `children` below it only once it opens, so what they hold
 * is not drawn before then.
 */
export function BottomSheet({
	open,
	onOpenChange,
	label,
	peek,
	above,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Names the handle that opens the sheet. */
	label: string;
	peek: ReactNode;
	/** Sits over the closed sheet's top edge. */
	above?: ReactNode;
	children: ReactNode;
}) {
	const isDark = useIsDark();
	const container = useRef<HTMLDivElement>(null);
	const peekBox = useRef<HTMLDivElement>(null);
	/** The height left for the children when open. */
	const [full, setFull] = useState(0);
	/** Their height while dragged. */
	const [dragged, setDragged] = useState<number | null>(null);
	const [drawn, setDrawn] = useState(false);
	const press = useRef<{
		x: number;
		y: number;
		from: number;
		dragging: boolean;
		last: { y: number; time: number };
		speed: number;
	} | null>(null);
	const justDragged = useRef(false);

	useEffect(() => {
		const measure = () => {
			const top = peekBox.current?.offsetHeight ?? 0;
			setFull(Math.max(0, (container.current?.clientHeight ?? 0) - top));
			// The map's credits sit on the closed sheet.
			document.documentElement.style.setProperty(
				"--atlas-sheet",
				`${top}px`,
			);
		};
		const observer = new ResizeObserver(measure);
		observer.observe(container.current!);
		observer.observe(peekBox.current!);
		return () => {
			observer.disconnect();
			document.documentElement.style.removeProperty("--atlas-sheet");
		};
	}, []);

	const settle = (next: boolean) => {
		if (next) setDrawn(true);
		setDragged(null);
		onOpenChange(next);
	};

	const onPointerDown = (event: PointerEvent) => {
		justDragged.current = false;
		if (event.button !== 0) return;
		press.current = {
			x: event.clientX,
			y: event.clientY,
			from: open ? full : 0,
			dragging: false,
			last: { y: event.clientY, time: event.timeStamp },
			speed: 0,
		};
	};
	const onPointerMove = (event: PointerEvent) => {
		const start = press.current;
		if (!start) return;
		const up = start.y - event.clientY;
		if (!start.dragging) {
			if (!isVerticalDrag(event.clientX - start.x, up)) return;
			start.dragging = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			setDrawn(true);
		}
		const elapsed = event.timeStamp - start.last.time;
		if (elapsed > 0) start.speed = (start.last.y - event.clientY) / elapsed;
		start.last = { y: event.clientY, time: event.timeStamp };
		setDragged(Math.max(0, Math.min(full, start.from + up)));
	};
	const onPointerUp = (event: PointerEvent) => {
		const start = press.current;
		press.current = null;
		if (!start?.dragging) return;
		justDragged.current = true;
		const height = start.from + start.y - event.clientY;
		// A pointer that stopped before letting go did not flick.
		const speed = event.timeStamp - start.last.time > 80 ? 0 : start.speed;
		settle(opensOnRelease(height, full, speed));
	};
	const onPointerCancel = () => {
		press.current = null;
		setDragged(null);
	};
	// The press that ends a drag is not a click on what it started on.
	const onClickCapture = (event: MouseEvent) => {
		if (!justDragged.current) return;
		justDragged.current = false;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<div ref={container} className="flex h-full flex-col justify-end">
			<div className="relative">
				{above && (
					<div
						className={`absolute right-2.5 bottom-full mb-2.5 transition-opacity ${open || dragged ? "invisible opacity-0" : ""}`}
					>
						{above}
					</div>
				)}
				<div
					className={`pointer-events-auto relative overflow-hidden rounded-t-2xl ${isDark ? "text-gray-100" : "text-gray-800"}`}
					style={{ ...glassStyle(isDark), marginBottom: -1 }}
				>
					<GlassOverlays isDark={isDark} />
					<div className="relative z-1">
						<div
							ref={peekBox}
							className="touch-pan-x pb-[env(safe-area-inset-bottom)] select-none"
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerUp}
							onPointerCancel={onPointerCancel}
							onClickCapture={onClickCapture}
						>
							<button
								type="button"
								aria-label={label}
								aria-expanded={open}
								onClick={() => settle(!open)}
								className="flex h-5 w-full cursor-grab items-center justify-center"
							>
								<span
									className={`h-1 w-10 rounded-full ${isDark ? "bg-white/30" : "bg-slate-400/70"}`}
								/>
							</button>
							{peek}
						</div>
						<div
							inert={!open}
							className={`relative overflow-hidden ${dragged === null ? "transition-[height] duration-300 ease-out motion-reduce:transition-none" : ""}`}
							style={{ height: dragged ?? (open ? full : 0) }}
							onTransitionEnd={(event) => {
								if (
									event.target === event.currentTarget &&
									!open
								)
									setDrawn(false);
							}}
						>
							<div
								className="flex flex-col"
								style={{ height: full }}
							>
								{(drawn || open) && children}
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
