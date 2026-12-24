"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
	isPanel,
	type NavGroup,
	type NavLink,
	type NavPanel,
} from "./navLinks";

const surfaceClass =
	"absolute top-full z-30 border border-white/80 bg-white/85 shadow-[0_12px_32px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-900/10";

const linkClass =
	"block px-3 text-left text-[14px] text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900";

/**
 * A nav item that opens a short list of links, or a panel of every group of
 * them as wide as the page, for keyboard, mouse and touch.
 */
export default function NavMenu({
	item,
	buttonClass,
}: {
	item: NavGroup | NavPanel;
	buttonClass: string;
}) {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const menuId = useId();

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			setOpen(false);
			button.current?.focus();
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	const renderLink = ({ href, label }: NavLink) => (
		<li key={href}>
			<Link
				href={href}
				// Opening the topics would otherwise fetch every one of them.
				prefetch={isPanel(item) ? false : undefined}
				onClick={() => setOpen(false)}
				className={`rounded ${isPanel(item) ? "py-1" : "py-1.5"} ${linkClass}`}
			>
				{label}
			</Link>
		</li>
	);

	return (
		<div
			ref={root}
			className={isPanel(item) ? undefined : "relative"}
			onBlur={(event) => {
				// Tabbing out of the menu closes it.
				if (!root.current?.contains(event.relatedTarget))
					setOpen(false);
			}}
		>
			<button
				ref={button}
				type="button"
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((value) => !value)}
				className={`inline-flex cursor-pointer items-center gap-1 ${buttonClass}`}
			>
				{item.label}
				<ChevronDown
					aria-hidden
					className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
				/>
			</button>
			{isPanel(item) ? (
				<div
					id={menuId}
					hidden={!open}
					className={`right-14 -mt-4 w-fit rounded-xl p-5 ${surfaceClass}`}
				>
					<div className="grid grid-cols-[repeat(3,auto)] gap-x-8 gap-y-6">
						{item.groups.map((group) => (
							<div key={group.label}>
								<p className="px-3 pb-1 text-[14px] font-semibold text-slate-900">
									{group.label}
								</p>
								<ul>{group.links.map(renderLink)}</ul>
							</div>
						))}
					</div>
					<Link
						href={item.all.href}
						onClick={() => setOpen(false)}
						className="mt-4 mr-3 ml-auto block w-fit rounded-md border border-slate-900/10 bg-white/60 px-3 py-1.5 text-[14px] font-medium text-slate-900 hover:bg-white"
					>
						{item.all.label}
					</Link>
				</div>
			) : (
				<ul
					id={menuId}
					hidden={!open}
					className={`right-0 mt-1 min-w-40 rounded-lg py-1 whitespace-nowrap ${surfaceClass}`}
				>
					{item.links.map(renderLink)}
				</ul>
			)}
		</div>
	);
}
