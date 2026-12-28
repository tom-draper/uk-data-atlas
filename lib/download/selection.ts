/**
 * The rules of the download selector, kept free of React so they can be
 * tested: which modules a choice pulls in, which licences it carries and how
 * big it is. The module list itself comes from the registry, through
 * `loadDownloadModules`, and is never written out here.
 */

export interface DownloadLicence {
	id: string;
	name: string;
	url: string;
	commercialUse: boolean;
	shareAlike: boolean;
}

export type DownloadFormat = "sqlite" | "parquet";

export const DOWNLOAD_FORMATS: readonly {
	id: DownloadFormat;
	label: string;
	detail: string;
}[] = [
	{
		id: "sqlite",
		label: "SQLite",
		detail: "One database file per module, compressed with zstd, joined with core by code.",
	},
	{
		id: "parquet",
		label: "Parquet",
		detail: "One file per measure, with DuckDB views over them.",
	},
];

export interface DownloadModule {
	id: string;
	kind: "theme" | "foundation";
	label: string;
	description: string;
	/** True for core: every download contains it. */
	alwaysIncluded: boolean;
	/** Modules this one needs beside core. */
	requires: readonly string[];
	datasetCount: number;
	/** Null when the licences of a foundation part were not recorded. */
	licences: readonly DownloadLicence[] | null;
	/** Bytes per format from the module build, or null when not measured. */
	bytes: Readonly<Record<DownloadFormat, number | null>>;
}

/** Boundaries ship as GeoParquet only; every other module has a database. */
export const hasDatabase = (id: string): boolean => id !== "boundaries";

const byId = (modules: readonly DownloadModule[]) =>
	new Map(modules.map((module) => [module.id, module]));

/** Ids in the registry's order, so a selection always reads the same way. */
const ordered = (
	modules: readonly DownloadModule[],
	ids: ReadonlySet<string>,
): string[] => modules.filter(({ id }) => ids.has(id)).map(({ id }) => id);

export interface AddedDependency {
	/** The module added. */
	id: string;
	/** The module that needs it. */
	by: string;
}

export interface ResolvedSelection {
	/** Every module in the download, in registry order. */
	selected: string[];
	/** Modules added because another one needs them, not chosen directly. */
	added: AddedDependency[];
}

/**
 * The modules a choice really means: the chosen ones, the modules always
 * included, and everything they require, followed transitively. Unknown ids
 * are dropped, so a hand-edited URL cannot break the page.
 */
export const resolveSelection = (
	modules: readonly DownloadModule[],
	chosen: Iterable<string>,
): ResolvedSelection => {
	const index = byId(modules);
	const picked = new Set(
		[...chosen].filter((id) => index.has(id)) as string[],
	);
	const selected = new Set<string>();
	const added: AddedDependency[] = [];
	const visit = (id: string, by: string | null) => {
		if (selected.has(id)) return;
		selected.add(id);
		if (by !== null && !picked.has(id)) added.push({ id, by });
		for (const required of index.get(id)?.requires ?? [])
			if (index.has(required)) visit(required, id);
	};
	for (const module of modules)
		if (module.alwaysIncluded) selected.add(module.id);
	for (const id of ordered(modules, picked)) visit(id, null);
	return {
		selected: ordered(modules, selected),
		added: added.filter(({ id }) => !index.get(id)?.alwaysIncluded),
	};
};

/** Modules that need `id`, directly or through another module. */
export const dependantsOf = (
	modules: readonly DownloadModule[],
	id: string,
): string[] => {
	const found = new Set<string>();
	const visit = (target: string) => {
		for (const module of modules)
			if (module.requires.includes(target) && !found.has(module.id)) {
				found.add(module.id);
				visit(module.id);
			}
	};
	visit(id);
	return ordered(modules, found);
};

export interface ToggleResult {
	selected: string[];
	/** Modules added with the one switched on. */
	added: string[];
	/** Modules taken out with the one switched off, as they need it. */
	removed: string[];
}

/**
 * Switches one module on or off. Switching on adds what it requires;
 * switching off takes out what requires it. A module always included stays.
 */
export const toggleModule = (
	modules: readonly DownloadModule[],
	current: readonly string[],
	id: string,
): ToggleResult => {
	const module = byId(modules).get(id);
	const unchanged = resolveSelection(modules, current).selected;
	if (!module || module.alwaysIncluded)
		return { selected: unchanged, added: [], removed: [] };
	if (unchanged.includes(id)) {
		const dependants = dependantsOf(modules, id).filter((other) =>
			unchanged.includes(other),
		);
		const out = new Set([id, ...dependants]);
		return {
			selected: unchanged.filter((other) => !out.has(other)),
			added: [],
			removed: dependants,
		};
	}
	const next = resolveSelection(modules, [...unchanged, id]).selected;
	return {
		selected: next,
		added: next.filter(
			(other) => other !== id && !unchanged.includes(other),
		),
		removed: [],
	};
};

/** Every module. */
export const selectAll = (modules: readonly DownloadModule[]): string[] =>
	modules.map(({ id }) => id);

/** Only the modules every download contains. */
export const selectRequiredOnly = (
	modules: readonly DownloadModule[],
): string[] => resolveSelection(modules, []).selected;

export interface LicenceSummary {
	licences: DownloadLicence[];
	/** Selected modules under a share-alike licence. */
	shareAlike: string[];
	/** Selected modules whose licences this build did not record. */
	unrecorded: string[];
	commercialUse: boolean;
}

/** The licences a selection carries, and what they ask of the user. */
export const summariseLicences = (
	modules: readonly DownloadModule[],
	selected: readonly string[],
): LicenceSummary => {
	const chosen = modules.filter(({ id }) => selected.includes(id));
	const licences = new Map<string, DownloadLicence>();
	for (const module of chosen)
		for (const licence of module.licences ?? [])
			licences.set(licence.id, licence);
	const list = [...licences.values()];
	return {
		licences: list,
		shareAlike: chosen
			.filter((module) => module.licences?.some((l) => l.shareAlike))
			.map(({ id }) => id),
		unrecorded: chosen
			.filter((module) => module.licences === null)
			.map(({ id }) => id),
		commercialUse: list.every((licence) => licence.commercialUse),
	};
};

export interface SizeSummary {
	/** Bytes of the measured modules in the chosen formats. */
	bytes: number;
	/** Selected modules with no measured size in a chosen format. */
	unmeasured: string[];
}

export const totalSize = (
	modules: readonly DownloadModule[],
	selected: readonly string[],
	formats: readonly DownloadFormat[],
): SizeSummary => {
	let bytes = 0;
	const unmeasured = new Set<string>();
	for (const module of modules) {
		if (!selected.includes(module.id)) continue;
		for (const format of formats) {
			const size = module.bytes[format];
			if (size === null) unmeasured.add(module.id);
			else bytes += size;
		}
	}
	return { bytes, unmeasured: ordered(modules, unmeasured) };
};

/** Sizes as the README prints them: 1.2 GB, 31 MB, 656 KB. */
export const formatSize = (bytes: number): string => {
	const units = ["bytes", "KB", "MB", "GB", "TB"];
	let value = bytes;
	let unit = 0;
	while (value >= 1000 && unit < units.length - 1) {
		value /= 1000;
		unit += 1;
	}
	if (unit === 0) return `${value} bytes`;
	return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
};

export const SELECTION_PARAM = "modules";
export const FORMAT_PARAM = "format";

/**
 * The selection as a URL value: "all", "core" for nothing beyond what is
 * always included, or the chosen ids less those always included.
 */
export const encodeSelection = (
	modules: readonly DownloadModule[],
	selected: readonly string[],
): string => {
	const resolved = resolveSelection(modules, selected).selected;
	if (resolved.length === modules.length) return "all";
	const extra = resolved.filter(
		(id) => !modules.find((module) => module.id === id)?.alwaysIncluded,
	);
	return extra.length === 0 ? "core" : extra.join(",");
};

/** The selection a URL value stands for. A missing value means every module. */
export const decodeSelection = (
	modules: readonly DownloadModule[],
	value: string | null | undefined,
): string[] => {
	if (value === null || value === undefined || value.trim() === "")
		return selectAll(modules);
	if (value === "all") return selectAll(modules);
	if (value === "core") return selectRequiredOnly(modules);
	return resolveSelection(
		modules,
		value.split(",").map((id) => id.trim()),
	).selected;
};

export const encodeFormats = (formats: readonly DownloadFormat[]): string =>
	DOWNLOAD_FORMATS.filter(({ id }) => formats.includes(id))
		.map(({ id }) => id)
		.join(",");

/** The formats a URL value stands for. A missing or empty value means all. */
export const decodeFormats = (
	value: string | null | undefined,
): DownloadFormat[] => {
	const all = DOWNLOAD_FORMATS.map(({ id }) => id);
	const asked = (value ?? "").split(",").map((part) => part.trim());
	const known = all.filter((id) => asked.includes(id));
	return known.length === 0 ? all : known;
};
