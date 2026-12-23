"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Shows the footer on every page but the atlas, whose map fills the screen. */
export function SiteFooter({ children }: { children: ReactNode }) {
	const path = usePathname();
	return path === "/atlas" || path.startsWith("/atlas/") ? null : children;
}
