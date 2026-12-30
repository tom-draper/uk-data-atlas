import { createContext, use } from "react";

/** True for the card held at the top of the chart panel. */
export const PinnedCardContext = createContext(false);

export const useIsPinnedCard = () => use(PinnedCardContext);
