import { SHARE_CARD_SIZE } from "@/lib/atlas/shareCard";
import { findingCard } from "@/lib/discover/findingCard";
import { LIFE_EXPECTANCY_FINDING } from "@/lib/discover/findings";

export const alt = `${LIFE_EXPECTANCY_FINDING.title}. A chart of life expectancy for men and women since 1980.`;
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default function Image() {
	return findingCard(LIFE_EXPECTANCY_FINDING);
}
