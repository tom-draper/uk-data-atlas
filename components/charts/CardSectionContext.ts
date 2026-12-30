import { createContext, use } from "react";

/**
 * True for cards listed under a section heading, which can leave out what the
 * heading already says: "2024" under "General Elections". A card on its own,
 * such as the pinned one, keeps its full heading.
 */
export const CardSectionContext = createContext(false);

export const useInCardSection = () => use(CardSectionContext);
/** True in the chart panel's sections, where small cards sit two to a row. */
export const CardRowContext = createContext(false);

export const useInCardRow = () => use(CardRowContext);

/** True for the card held at the top of the chart panel. */
export const PinnedCardContext = createContext(false);

export const useIsPinnedCard = () => use(PinnedCardContext);
