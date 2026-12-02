"use client";

import Link from "next/link";
import { type ComponentProps, useState } from "react";

/**
 * A link that prefetches its page only once the visitor shows intent, by
 * hovering, focusing or touching it. A default `<Link>` to a static page
 * prefetches the whole page as it scrolls into view, so a long list of places
 * would download hundreds of pages nobody opens, and render each on-demand
 * ward or parish on the server.
 */
export function IntentLink({
	onMouseEnter,
	onFocus,
	onTouchStart,
	...props
}: Omit<ComponentProps<typeof Link>, "prefetch">) {
	const [active, setActive] = useState(false);
	return (
		<Link
			{...props}
			prefetch={active ? null : false}
			onMouseEnter={(event) => {
				setActive(true);
				onMouseEnter?.(event);
			}}
			onFocus={(event) => {
				setActive(true);
				onFocus?.(event);
			}}
			onTouchStart={(event) => {
				setActive(true);
				onTouchStart?.(event);
			}}
		/>
	);
}
