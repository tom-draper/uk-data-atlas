import { useIsDark } from "@/lib/context/ThemeContext";
import { panelTheme, glassStyle } from "@/lib/ui/panelTheme";
import GlassOverlays from "./GlassOverlays";
import { gazetteer } from "@lib/data/gazetteer/static";
import { PopulationDataset } from "@lib/types";

// Curated places and councils, both provided by the gazetteer.
const LOCATION_NAMES = gazetteer.places();
import {
	useState,
	useDeferredValue,
	useEffect,
	useId,
	useRef,
	useMemo,
} from "react";
import { formatCount } from "@/lib/utils/formatCount";
import { useLocationPopulations } from "@/lib/data/useLocationPopulations";

interface LocationPanelProps {
	selectedLocation: string | null;
	onLocationClick: (location: string) => void;
	/**
	 * A fallback for data releases without the standalone place populations
	 * file (see `useLocationPopulations`). Absent whenever no population chart
	 * is enabled, because the dataset is fetched per chart.
	 */
	populationDataset: PopulationDataset | undefined;
}

export default function LocationPanel({
	selectedLocation,
	onLocationClick,
	populationDataset,
}: LocationPanelProps) {
	const [searchOpen, setSearchOpen] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const searchId = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const searchToggleRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (searchOpen) inputRef.current?.focus();
	}, [searchOpen]);

	const deferredSearchQuery = useDeferredValue(searchQuery);

	const fetchedPopulations = useLocationPopulations();
	const locationPopulations =
		fetchedPopulations ?? populationDataset?.locationPopulations;

	const allLocations = useMemo(() => {
		return LOCATION_NAMES.flatMap((name) => {
			const totalPopulation = locationPopulations?.[name] || 0;
			if (totalPopulation <= 0) return [];
			return [{ name, totalPopulation }];
		}).sort((a, b) => b.totalPopulation - a.totalPopulation);
	}, [locationPopulations]);

	const filteredLocations = useMemo(() => {
		if (!deferredSearchQuery.trim()) return allLocations;

		const query = deferredSearchQuery.toLowerCase();
		return allLocations.filter(({ name }: { name: string }) =>
			name.toLowerCase().includes(query),
		);
	}, [allLocations, deferredSearchQuery]);

	const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		setSearchQuery(e.target.value);
	};

	const handleSearchToggle = () => {
		if (searchOpen) {
			searchToggleRef.current?.focus();
			setSearchQuery("");
		}
		setSearchOpen(!searchOpen);
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter" && filteredLocations.length > 0) {
			const location = filteredLocations[0];
			onLocationClick(location.name);
		} else if (e.key === "Escape" && searchOpen) {
			// Closes the search only: the map would let go of its area too.
			e.preventDefault();
			handleSearchToggle();
		}
	};

	const isDark = useIsDark();
	const t = panelTheme(isDark);

	return (
		<div
			className={`rounded-md flex flex-col h-full relative overflow-hidden ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
		>
			<GlassOverlays isDark={isDark} />
			{/* Content sits above overlays */}
			<div
				className="relative flex flex-col h-full"
				style={{ zIndex: 1 }}
			>
				{/* Header with search */}
				<div
					className={`shrink-0 ${t.section} flex items-center overflow-hidden`}
				>
					<h2
						className={`grow px-2.5 pt-2.5 pb-2 text-sm font-semibold tracking-tight ${t.heading}`}
					>
						Places
					</h2>
					<div className="flex items-center transition-all duration-200">
						<div className="grow" inert={!searchOpen}>
							<input
								id={searchId}
								ref={inputRef}
								type="text"
								aria-label="Search places"
								value={searchQuery}
								onChange={handleSearchChange}
								onKeyDown={handleKeyDown}
								placeholder="Search places..."
								className={`outline-none text-xs px-1 py-1 mt-0.5 transition-all border-b! border-white/20 duration-200 w-full bg-transparent ${t.text} ${searchOpen ? "opacity-100" : "opacity-0 px-0"}`}
							/>
						</div>
						<button
							ref={searchToggleRef}
							type="button"
							aria-label={
								searchOpen
									? "Close place search"
									: "Open place search"
							}
							aria-expanded={searchOpen}
							aria-controls={searchId}
							onClick={handleSearchToggle}
							className={`mr-3 ml-2 transition-colors cursor-pointer ${t.textMuted} hover:${isDark ? "text-gray-200" : "text-gray-600"}`}
						>
							{searchOpen ? (
								<svg
									xmlns="http://www.w3.org/2000/svg"
									fill="none"
									viewBox="0 0 24 24"
									strokeWidth="2"
									stroke="currentColor"
									className="h-4.5"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										d="M6 18L18 6M6 6l12 12"
									/>
								</svg>
							) : (
								<svg
									xmlns="http://www.w3.org/2000/svg"
									fill="none"
									viewBox="0 0 24 24"
									strokeWidth="2"
									stroke="currentColor"
									className="h-4.5"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
									/>
								</svg>
							)}
						</button>
					</div>
				</div>

				{/* Scrollable location list */}
				<div className="overflow-y-auto scroll-container flex-1 p-1 pt-0.5">
					{filteredLocations.map(({ name, totalPopulation }) => (
						<button
							type="button"
							key={name}
							onClick={() => onLocationClick(name)}
							className={`w-full text-left px-2 py-1 max-md:py-1.5 rounded transition-all duration-200 text-xs cursor-pointer flex justify-between items-center ${
								selectedLocation === name
									? isDark
										? "bg-white/15 text-gray-100"
										: "bg-white/60 text-gray-800"
									: isDark
										? "hover:bg-white/10 text-gray-400 hover:text-gray-200"
										: "hover:bg-white/40 text-gray-600 hover:text-gray-800"
							}`}
						>
							<span className="font-normal truncate mr-2">
								{name}
							</span>
							<span
								className={`text-xs tabular-nums shrink-0 ${t.textMuted}`}
							>
								{formatCount(totalPopulation)}
							</span>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
