import type { ReactNode } from "react";

function Icon({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<svg
			aria-hidden
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.75}
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
		>
			{children}
		</svg>
	);
}

/** A magnifying glass with a longer handle than Lucide's. */
export function SearchIcon({ className }: { className?: string }) {
	return (
		<Icon className={className}>
			<circle cx="9.75" cy="9.75" r="6.25" />
			<path d="M14.17 14.17 20.5 20.5" />
		</Icon>
	);
}

/** A slimmer crescent than Lucide's. */
export function MoonIcon({ className }: { className?: string }) {
	return (
		<Icon className={className}>
			<path d="M9.34 3.76a8.5 8.5 0 1 0 10.9 10.9 7.9 7.9 0 0 1-10.9-10.9Z" />
		</Icon>
	);
}
