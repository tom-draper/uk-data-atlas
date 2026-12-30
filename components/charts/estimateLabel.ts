import type { SelectedArea } from "@/lib/types";
import { CONSTITUENCY_ESTIMATE_NOTE } from "./ConstituencyEstimateIndicator";
import { LOCAL_AUTHORITY_ESTIMATE_NOTE } from "./LocalAuthorityEstimateIndicator";

/** Whose figure a card shows where the hovered ward has none of its own. */
export function estimateLabel(note: string, area: SelectedArea | null): string {
	if (note === CONSTITUENCY_ESTIMATE_NOTE) return "Constituency figure";
	if (note !== LOCAL_AUTHORITY_ESTIMATE_NOTE) return "Estimate";
	const council = area?.type === "ward" ? area.data?.ladName : undefined;
	return council ? `${council} figure` : "Council figure";
}
