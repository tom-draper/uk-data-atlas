import { readFileSync } from "node:fs";

export type AreaPropertyAdapter = {
	codeProperty: string;
	nameProperty: string;
	/**
	 * Name an area whose name property is blank by its code, for a release
	 * that names only some of its areas, such as the 2001 Scottish data zones.
	 */
	unnamedByCode?: boolean;
};

export type AreaAdapterManifest = Record<string, AreaPropertyAdapter>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isAreaPropertyAdapter = (value: unknown): value is AreaPropertyAdapter =>
	isRecord(value) &&
	typeof value.codeProperty === "string" &&
	typeof value.nameProperty === "string" &&
	(value.unnamedByCode === undefined ||
		typeof value.unnamedByCode === "boolean");

export const readAreaAdapters = (path: string): AreaAdapterManifest => {
	const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
	if (
		!isRecord(parsed) ||
		parsed.schemaVersion !== 1 ||
		!isRecord(parsed.releases)
	) {
		throw new Error(`Invalid area adapter manifest at ${path}`);
	}
	return Object.fromEntries(
		Object.entries(parsed.releases).map(([identity, adapter]) => {
			if (!isAreaPropertyAdapter(adapter)) {
				throw new Error(
					`Invalid area adapter for ${identity} at ${path}`,
				);
			}
			return [identity, adapter];
		}),
	);
};
