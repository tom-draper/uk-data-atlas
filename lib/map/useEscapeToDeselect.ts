import { useEffect } from "react";

/** Whether an Escape press is left for the map: a search box it closes prevents its default. */
export const escapeIsForMap = (
	event: Pick<KeyboardEvent, "key" | "defaultPrevented">,
): boolean => event.key === "Escape" && !event.defaultPrevented;

/** Lets go of the clicked area when Escape is pressed. */
export function useEscapeToDeselect(deselect: () => void) {
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (escapeIsForMap(event)) deselect();
		};
		// On the window, so it hears the key after the page's own controls.
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [deselect]);
}
