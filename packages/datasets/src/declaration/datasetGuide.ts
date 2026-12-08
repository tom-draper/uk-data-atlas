import { DATASET_DECLARATIONS } from "../data/declarations.ts";
import type { DatasetGuide } from "./guides.ts";
import { UNDECLARED_GUIDES } from "./undeclaredGuides.ts";

/**
 * One dataset's guide, read from its declaration when it has one. It equals
 * the dataset's entry in `DATASET_GUIDES`, but the web app bundles the
 * declarations anyway, so this spares it the generated copy of every guide.
 */
export const datasetGuide = (id: string): DatasetGuide | undefined => {
	const declaration = DATASET_DECLARATIONS.find(
		(candidate) => candidate.id === id,
	);
	if (!declaration) return UNDECLARED_GUIDES[id];
	const { topic, related, guide } = declaration;
	return { ...guide, topic, ...(related ? { related } : {}) };
};
