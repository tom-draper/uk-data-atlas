"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { isGroup, type NavItem, type NavLink } from "./navLinks";

const itemClass =
	"block rounded-md px-3 py-2.5 text-[15px] text-slate-700 hover:bg-slate-900/[0.04] hover:text-slate-900";

const primaryClass =
	"my-1 block rounded-md bg-slate-900 px-3 py-2.5 text-[15px] font-medium text-white hover:bg-slate-800";

/** The site navigation below the sm breakpoint, as a disclosure panel. */
export default function MobileNav({ items }: { items: NavItem[] }) {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const panelId = useId();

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

	const close = () => setOpen(false);
	const renderLink = (link: NavLink) => (
		<li key={link.href}>
			{link.external ? (
				<a
					href={link.href}
					target="_blank"
					rel="noopener noreferrer"
					onClick={close}
					className={itemClass}
				>
					{link.label}
				</a>
			) : (
				<Link
					href={link.href}
					onClick={close}
					className={link.primary ? primaryClass : itemClass}
				>
					{link.label}
				</Link>
			)}
		</li>
	);

	return (
		<div ref={root} className="flex justify-end sm:hidden">
			<button
				ref={button}
				type="button"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[14px] text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900"
			>
				{open ? (
					<X aria-hidden className="h-4 w-4" />
				) : (
					<Menu aria-hidden className="h-4 w-4" />
				)}
				Menu
			</button>
			<div
				id={panelId}
				hidden={!open}
				className="absolute inset-x-4 top-full z-40 rounded-lg border border-slate-900/10 bg-white p-2 shadow-[0_12px_32px_rgba(15,23,42,0.14)]"
			>
				<ul>
					{items.map((item) =>
						isGroup(item) ? (
							<li
								key={item.label}
								className="my-1 border-y border-slate-900/5 py-1"
							>
								<p className="px-3 pt-2 pb-1 text-[12px] font-medium tracking-wide text-slate-400 uppercase">
									{item.label}
								</p>
								<ul>{item.links.map(renderLink)}</ul>
							</li>
						) : (
							renderLink(item)
						),
					)}
				</ul>
			</div>
		</div>
	);
}
