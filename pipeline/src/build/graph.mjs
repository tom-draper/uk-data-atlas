import { apiStages } from "./api-stages.mjs";
import { websiteStages } from "./website-stages.mjs";
import { assertStageOwnership } from "./ownership.mjs";

// A graph in which two stages declare one path does not load.
export const buildDataStages = assertStageOwnership([
	...apiStages,
	...websiteStages,
]);
