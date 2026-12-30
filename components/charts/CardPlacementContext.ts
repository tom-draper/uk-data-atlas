import { createContext, use } from "react";

/** True in the chart panel's sections, where small cards sit two to a row. */
export const CardRowContext = createContext(false);

export const useInCardRow = () => use(CardRowContext);

/** True for the card held at the top of the chart panel. */
export const PinnedCardContext = createContext(false);

export const useIsPinnedCard = () => use(PinnedCardContext);
