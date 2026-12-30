import { useEffect, type RefObject } from "react";

/** Closes a menu on a press outside `ref`, or on Escape. */
export function useDismiss(
	open: boolean,
	ref: RefObject<HTMLElement | null>,
	close: () => void,
) {
	useEffect(() => {
		if (!open) return;
		const onPress = (event: PointerEvent) => {
			if (!ref.current?.contains(event.target as Node)) close();
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			// Closes the menu only: the map would let go of its area too.
			event.preventDefault();
			close();
			ref.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
		};
		document.addEventListener("pointerdown", onPress);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onPress);
			document.removeEventListener("keydown", onKey);
		};
	}, [open, ref, close]);
}
