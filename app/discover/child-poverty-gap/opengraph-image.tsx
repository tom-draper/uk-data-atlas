import { SHARE_CARD_SIZE } from "@/lib/atlas/shareCard";
import { findingCard } from "@/lib/discover/findingCard";
import { CHILD_POVERTY_FINDING } from "@/lib/discover/findings";

export const alt = `${CHILD_POVERTY_FINDING.title}. A chart of every council area in the UK, highest to lowest.`;
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default function Image() {
	return findingCard(CHILD_POVERTY_FINDING);
}
