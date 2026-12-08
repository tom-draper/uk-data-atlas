import { decodeAgeArrays, encodeAgeArrays } from "./ageArrays.ts";
import { decodeDataColumns } from "./dataColumns.ts";
import { decodeYearArrays, encodeYearArrays } from "./yearArrays.ts";

/**
 * Compiled datasets are written to disk with their dense number maps as arrays,
 * and expanded again on reading. Each codec touches only the dataset types it
 * names, so a payload passes through the ones that do not apply unchanged.
 */

/** The payload as it is written to disk. */
export const encodeCompactPayload = (payload: unknown) =>
	encodeYearArrays(encodeAgeArrays(payload));

/**
 * The payload as the browser and the compiler see it. Region chunks also write
 * their records as columns (see dataColumns.ts), which are expanded first.
 */
export const decodeCompactPayload = (payload: unknown) =>
	decodeYearArrays(decodeAgeArrays(decodeDataColumns(payload)));

export { decodeDataColumns, encodeDataColumns } from "./dataColumns.ts";
