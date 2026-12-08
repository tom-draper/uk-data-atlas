import { DECLARED_GUIDES } from "./declaredGuides.ts";
import { UNDECLARED_GUIDES } from "./undeclaredGuides.ts";
import type { DatasetTopic } from "./taxonomy.ts";

/**
 * The words about each dataset, keyed by the dataset's public id: the docs and
 * `/datasets` pages read them, in the theme and topic order of the registry.
 * A declared dataset writes its own in its declaration (`guide`), generated
 * into `declaredGuides.ts` so this module needs no readers. The census tables
 * have no declaration yet, so theirs are written in `undeclaredGuides.ts`.
 */
export interface DatasetGuide {
	/** The dataset's name on the docs and `/datasets` pages. */
	title: string;
	/** The one topic the dataset is filed under. */
	topic: DatasetTopic;
	/**
	 * Other topics the dataset is also listed under, as in its declaration
	 * (a test checks they agree). They only affect discovery: the primary
	 * topic decides the theme, module, source path and builds.
	 */
	related?: readonly DatasetTopic[];
	/** A plain explanation of what the dataset measures. */
	about: string;
	/**
	 * What the data is and why you'd use it, with the Atlas legend and
	 * regional summary behaviour, for the docs. Defaults to `about`.
	 */
	summary?: string;
	/**
	 * The geography the publisher released it for, when the Atlas maps it on
	 * another: crime is published for community safety partnerships and drawn
	 * on their councils.
	 */
	publishedOn?: string;
}

export const DATASET_GUIDES: Readonly<Record<string, DatasetGuide>> = {
	...DECLARED_GUIDES,
	...UNDECLARED_GUIDES,
};
