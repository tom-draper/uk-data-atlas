"use client";
import { X } from "lucide-react";
import { SelectedArea } from "@lib/types";
import { usePanelContext } from "@/lib/context/PanelContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import { gazetteer } from "@/lib/data/gazetteer/static";
import { SearchIcon } from "@/components/navigation/icons";
import { panelTheme } from "@/lib/ui/panelTheme";

function localAuthorityContext(
	code: string,
	data: Extract<SelectedArea, { type: "localAuthority" }>["data"],
) {
	if (!data) return { subtitle: "", regionCode: "" };

	const mappedRegion = gazetteer
		.ancestors(code)
		.find((area) => area.level === "region");
	const regionName = data.regionName || mappedRegion?.name || "";
	const regionCode = data.regionCode || mappedRegion?.code || "";

	return {
		subtitle: regionCountryLabel(regionName, data.countryName),
		regionCode,
	};
}

function regionCountryLabel(regionName: string, countryName: string) {
	return [regionName, countryName]
		.filter(Boolean)
		.filter(
			(value, index, values) =>
				values.findIndex(
					(candidate) =>
						candidate.toLowerCase() === value.toLowerCase(),
				) === index,
		)
		.join(", ");
}

export function panelHeaderDetails(
	selectedLocation: string | null,
	selectedArea: SelectedArea | null,
) {
	if (selectedArea == null) {
		return {
			title: selectedLocation || "",
			subtitle: "United Kingdom",
			code: "",
		};
	}

	const fallback = {
		title: selectedArea.name || selectedArea.code,
		subtitle: "",
		code: selectedArea.code,
	};

	switch (selectedArea.type) {
		case "ward":
			return {
				title:
					selectedArea.data?.wardName ||
					selectedArea.name ||
					selectedArea.code,
				subtitle: selectedArea.data?.ladName ?? "",
				code: [selectedArea.data?.ladCode, selectedArea.code]
					.filter(Boolean)
					.join(" "),
			};
		case "constituency": {
			const regionCode = selectedArea.data?.regionName
				? (gazetteer.resolveName(
						selectedArea.data.regionName,
						"region",
					)[0]?.code ?? "")
				: "";
			return {
				title:
					selectedArea.data?.constituencyName ||
					selectedArea.name ||
					selectedArea.code,
				subtitle: selectedArea.data
					? regionCountryLabel(
							selectedArea.data.regionName,
							selectedArea.data.countryName,
						)
					: "",
				code: [regionCode, selectedArea.code].filter(Boolean).join(" "),
			};
		}
		case "localAuthority": {
			const { subtitle, regionCode } = localAuthorityContext(
				selectedArea.code,
				selectedArea.data,
			);
			return {
				title:
					selectedArea.data?.ladName ||
					selectedArea.name ||
					selectedArea.code,
				subtitle,
				code: [regionCode, selectedArea.code].filter(Boolean).join(" "),
			};
		}
		case "lsoa":
			return {
				title:
					selectedArea.data?.lsoaName ||
					selectedArea.name ||
					selectedArea.code,
				subtitle: selectedArea.data?.ladName ?? "",
				code: [selectedArea.data?.ladCode, selectedArea.code]
					.filter(Boolean)
					.join(" "),
			};
		case "dataZone":
			return {
				title: selectedArea.name || selectedArea.code,
				subtitle: "",
				code: selectedArea.code,
			};
		case "superOutputArea":
			return {
				title: selectedArea.name || selectedArea.code,
				subtitle: "",
				code: selectedArea.code,
			};
		case "itl1":
		case "itl2":
		case "itl3": {
			const council = selectedArea.localAuthority;
			return {
				...fallback,
				subtitle: council ? `Local figures for ${council.name}` : "",
			};
		}
	}

	return fallback;
}

export default function PanelHeader({
	settingsOpen = false,
	onToggleSettings,
	compact = false,
}: {
	settingsOpen?: boolean;
	/** Draws the button that finds a dataset to show, then closes the list. */
	onToggleSettings?: () => void;
	/** Closes the gap above, for a header under a sheet's handle. */
	compact?: boolean;
}) {
	const { selectedArea, selectedLocation } = usePanelContext();
	const isDark = useIsDark();
	const t = panelTheme(isDark);
	const { title, subtitle, code } = panelHeaderDetails(
		selectedLocation,
		selectedArea,
	);
	const buttonLabel = settingsOpen ? "Back to the charts" : "Find a dataset";

	return (
		<div className={`px-3.5 pb-2.5 ${compact ? "" : "pt-3"}`}>
			<div className="flex items-center justify-between">
				<h2
					className={`min-w-0 truncate text-[17px] leading-6 font-semibold tracking-tight ${t.heading}`}
				>
					{title}
				</h2>
				{onToggleSettings && (
					<button
						type="button"
						onClick={onToggleSettings}
						className={`-mr-1 shrink-0 rounded p-1 transition-colors cursor-pointer ${t.textMuted} ${isDark ? "hover:text-gray-200" : "hover:text-gray-600"}`}
						title={buttonLabel}
						aria-label={buttonLabel}
						aria-expanded={settingsOpen}
					>
						{settingsOpen ? (
							<X className="size-[18px]" />
						) : (
							<SearchIcon className="size-[18px]" />
						)}
					</button>
				)}
			</div>
			<div className={`${t.textMuted} text-xs`}>
				{code ? (
					<div className="flex justify-between gap-2">
						<span>{subtitle}</span>
						{/* The codes stack before the name gives up any width. */}
						<span className="shrink-[99999] text-right">
							{code}
						</span>
					</div>
				) : (
					subtitle
				)}
			</div>
		</div>
	);
}
