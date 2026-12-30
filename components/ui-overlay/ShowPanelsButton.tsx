import { Eye } from "lucide-react";
import { useIsDark } from "@/lib/context/ThemeContext";
import { glassStyle } from "@/lib/ui/panelTheme";

/** Brings back the panels, whose own switch goes away with them. */
export function ShowPanelsButton({ onClick }: { onClick: () => void }) {
	const isDark = useIsDark();
	return (
		<button
			type="button"
			onClick={onClick}
			className={`fixed bottom-2.5 left-2.5 z-50 flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium cursor-pointer ${isDark ? "text-gray-100" : "text-gray-800"}`}
			style={glassStyle(isDark)}
		>
			<Eye size={14} aria-hidden />
			Show panels
		</button>
	);
}
