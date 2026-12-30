"use client";
import type { ComponentProps } from "react";
import { useIsDark } from "@/lib/context/ThemeContext";
import { panelTheme } from "@/lib/ui/panelTheme";
import { AtlasMenu } from "./AtlasMenu";
import { AtlasSearch } from "./AtlasSearch";
import { AtlasTrail } from "./AtlasTrail";
import { GlassBox } from "./GlassBox";

/** The atlas's title, its search, and where the area shown is. */
export function SearchPanel({
	codeMapper,
	...search
}: ComponentProps<typeof AtlasSearch> &
	Pick<ComponentProps<typeof AtlasTrail>, "codeMapper">) {
	const theme = panelTheme(useIsDark());
	return (
		<GlassBox className="w-[330px]">
			<div className="flex h-11 items-center justify-between pr-1.5 pl-3.5">
				<h1
					className={`text-[15px] font-semibold tracking-tight ${theme.heading}`}
				>
					UK Data Atlas
				</h1>
				<AtlasMenu />
			</div>
			<div className="flex px-2.5">
				<AtlasSearch {...search} />
			</div>
			<div className="px-3.5 pt-2.5 pb-3">
				<AtlasTrail
					codeMapper={codeMapper}
					onLocationClick={search.onLocationClick}
				/>
			</div>
		</GlassBox>
	);
}
