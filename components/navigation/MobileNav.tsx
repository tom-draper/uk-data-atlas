"use client";

import { ChevronDown, Menu, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
	isGroup,
	isPanel,
	type NavItem,
	type NavLink,
	type SectionPanel,
} from "./navLinks";

const itemClass =
	"block rounded-md px-3 py-2.5 text-[15px] text-slate-700 hover:bg-slate-900/[0.04] hover:text-slate-900";

const summaryClass = `flex cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden ${itemClass}`;

/** Groups of links behind one item, open one group at a time. */
function Panel({
	item: { label, groups, all },
	open = false,
	renderLink,
}: {
	item: SectionPanel;
	open?: boolean;
	renderLink: (link: NavLink) => ReactNode;
}) {
	return (
		<li>
			<details open={open} className="group/panel">
				<summary className={summaryClass}>
					{label}
					<ChevronDown
						aria-hidden
						className="h-4 w-4 text-slate-400 transition-transform group-open/panel:rotate-180"
					/>
				</summary>
				<ul className="mb-1 ml-3 border-l border-slate-900/10 pl-1">
					{groups.map((group) => (
						<li key={group.label}>
							<details name="nav-groups" className="group/links">
								<summary className={summaryClass}>
									{group.label}
									<ChevronDown
										aria-hidden
										className="h-4 w-4 text-slate-400 transition-transform group-open/links:rotate-180"
									/>
								</summary>
								<ul className="pl-3">
									{group.links.map(renderLink)}
								</ul>
							</details>
						</li>
					))}
					{all && renderLink(all)}
				</ul>
			</details>
		</li>
	);
}

/**
 * The site navigation below the lg breakpoint, as a disclosure panel. A section
 * whose sidebar is hidden at that width puts its pages first, already open.
 */
export default function MobileNav({
	items,
	section,
}: {
	items: NavItem[];
	section?: SectionPanel;
}) {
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
			<Link href={link.href} onClick={close} className={itemClass}>
				{link.label}
			</Link>
		</li>
	);

	return (
		<div ref={root} className="lg:hidden">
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
				className="absolute inset-x-4 top-full sm:inset-x-10 z-40 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-lg border border-slate-900/10 bg-white p-2 shadow-[0_12px_32px_rgba(15,23,42,0.14)]"
			>
				{section && (
					<ul className="mb-1 border-b border-slate-900/5 pb-1">
						<Panel item={section} open renderLink={renderLink} />
					</ul>
				)}
				<ul>
					{items.map((item) =>
						isGroup(item) ? (
							<li
								key={item.label}
								className="my-1 border-y border-slate-900/5 py-1"
							>
								<p className="px-3 pt-2 pb-1 text-[13px] font-medium text-slate-500">
									{item.label}
								</p>
								<ul>{item.links.map(renderLink)}</ul>
							</li>
						) : isPanel(item) ? (
							<Panel
								key={item.label}
								item={item}
								renderLink={renderLink}
							/>
						) : (
							renderLink(item)
						),
					)}
				</ul>
			</div>
		</div>
	);
}
