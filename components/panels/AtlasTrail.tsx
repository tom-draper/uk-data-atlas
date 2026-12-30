"use client";
import { Fragment } from "react";
import { atlasTrail } from "@/lib/atlas/atlasPlaces";
import { usePanelContext } from "@/lib/context/PanelContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import type { CodeMapper } from "@/lib/data/boundaries/codeMapper";

/** The way from the UK to the area shown, each step but the last opening it. */
export function AtlasTrail({
	codeMapper,
	onLocationClick,
}: {
	codeMapper?: CodeMapper;
	onLocationClick: (location: string) => void;
}) {
	const { selectedArea: area, selectedLocation } = usePanelContext();
	const isDark = useIsDark();
	const council =
		area?.type === "ward"
			? codeMapper?.getLadForWard(area.code)
			: area && "localAuthority" in area
				? area.localAuthority?.code
				: undefined;
	const steps = atlasTrail(
		selectedLocation ?? "United Kingdom",
		area,
		area?.name ?? "",
		council,
	);

	return (
		<nav
			aria-label="Area shown"
			className={`flex items-center gap-1.5 text-xs whitespace-nowrap ${isDark ? "text-gray-400" : "text-slate-500"}`}
		>
			{steps.map(({ name, place }, position) => {
				const last = position === steps.length - 1;
				return (
					<Fragment key={`${position}-${name}`}>
						{position > 0 && <span aria-hidden>›</span>}
						{last || !place ? (
							<span
								aria-current={last ? "location" : undefined}
								title={name}
								className={`min-w-0 truncate font-semibold ${isDark ? "text-gray-100" : "text-gray-800"}`}
							>
								{name}
							</span>
						) : (
							<button
								type="button"
								title={name}
								onClick={() => onLocationClick(place)}
								className={`cursor-pointer truncate hover:underline ${position === 0 ? "shrink-0" : "min-w-0"}`}
							>
								{name}
							</button>
						)}
					</Fragment>
				);
			})}
		</nav>
	);
}
