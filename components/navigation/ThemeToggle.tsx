"use client";

import { Sun } from "lucide-react";
import { MoonIcon } from "./icons";
import { toggleTheme } from "@/lib/ui/siteTheme";

/**
 * Switches the site between light and dark. Both icons are always in the
 * page and CSS picks one, as the server cannot know the reader's theme.
 */
export default function ThemeToggle() {
	return (
		<button
			type="button"
			onClick={toggleTheme}
			aria-label="Switch between light and dark"
			title="Switch between light and dark"
			className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900"
		>
			<MoonIcon className="h-[18px] w-[18px] dark:hidden" />
			<Sun
				aria-hidden
				strokeWidth={1.75}
				className="hidden h-[18px] w-[18px] dark:block"
			/>
		</button>
	);
}
