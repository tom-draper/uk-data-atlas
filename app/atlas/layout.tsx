/** Keeps the site's dark theme off the atlas, which has themes of its own. */
export default function AtlasLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<div data-own-theme className="contents">
			{children}
		</div>
	);
}
