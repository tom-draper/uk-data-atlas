import { SHARE_CARD_SIZE } from "@/lib/atlas/shareCard";
import { findingCard } from "@/lib/discover/findingCard";
import { HOUSE_PRICE_FINDING } from "@/lib/discover/findings";

export const alt = `${HOUSE_PRICE_FINDING.title}. A chart of prices in both since 2002.`;
export const size = SHARE_CARD_SIZE;
export const contentType = "image/png";

export default function Image() {
	return findingCard(HOUSE_PRICE_FINDING);
}
