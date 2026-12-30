import type { NationPopulationState } from "@/lib/population/useNationPopulation";

/**
 * Names the nation whose own estimates a card shows, in its header, where it
 * adds no height as areas are hovered. The tooltip gives the publisher.
 */
export function NationLabel({ nation }: { nation: NationPopulationState }) {
	return (
		<span className="mr-2 text-[10px] text-gray-500" title={nation.note}>
			{nation.nation}
		</span>
	);
}
