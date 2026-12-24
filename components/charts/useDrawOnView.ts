import { useEffect, useRef, useState } from "react";

/** Holds a chart back until it scrolls into view, then lets it draw. */
export function useDrawOnView() {
	const ref = useRef<HTMLDivElement>(null);
	const [waiting, setWaiting] = useState(false);
	useEffect(() => {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry) return;
				if (entry.isIntersecting) {
					setWaiting(false);
					observer.disconnect();
				} else if (entry.boundingClientRect.top > 0) setWaiting(true);
			},
			{ rootMargin: "0px 0px -25% 0px" },
		);
		observer.observe(ref.current!);
		return () => observer.disconnect();
	}, []);
	return { ref, waiting };
}
