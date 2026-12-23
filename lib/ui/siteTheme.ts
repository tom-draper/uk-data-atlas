import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./siteThemeScript";

/**
 * The light or dark theme of every page but the atlas, which has its own.
 * It is an attribute of <html>, and `app/globals.css` holds its colours.
 */
const isDark = () => document.documentElement.dataset.theme === "dark";

export function toggleTheme() {
	const theme = isDark() ? "light" : "dark";
	document.documentElement.dataset.theme = theme;
	try {
		localStorage.setItem(THEME_STORAGE_KEY, theme);
	} catch {
		// Storage can be blocked, and then the choice lasts for this visit.
	}
}

function subscribe(onChange: () => void) {
	const observer = new MutationObserver(onChange);
	observer.observe(document.documentElement, {
		attributeFilter: ["data-theme"],
	});
	return () => observer.disconnect();
}

/** Whether the dark theme is on, for what CSS cannot reach, such as a map. */
export const useSiteIsDark = () =>
	useSyncExternalStore(subscribe, isDark, () => false);
