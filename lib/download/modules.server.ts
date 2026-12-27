import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	buildModuleManifests,
	compressedBuild,
	type CompressedFile,
	type ModuleBuild,
	type ModuleLicenceInput,
} from "@uk-data-atlas/datasets/registry";
import { loadCatalogue } from "@/lib/docs/catalogue";
import { readBoundaryFiles } from "./boundaries.server";
import type { DownloadFormat, DownloadModule } from "./selection";

const ROOT = process.cwd();
const BUILD_FILE = join(
	/* turbopackIgnore: true */ ROOT,
	"data/build/modules/build.json",
);
/** Compressed database sizes, written by `pnpm data:dist`. */
const DOWNLOADS_RECORD = join(
	/* turbopackIgnore: true */ ROOT,
	"data/build/module-downloads.json",
);
const SOURCE = join(/* turbopackIgnore: true */ ROOT, "data/source");
const RELEASE_FILE = join(
	/* turbopackIgnore: true */ ROOT,
	"data-release.json",
);

export interface ReleaseInfo {
	/** The data release tag, such as "data-2026-12-14". */
	tag: string | null;
	/** The release date, as YYYY-MM-DD, read from the tag. */
	date: string | null;
	/** The name the dist folder uses, such as "2026-12-14". */
	name: string;
}

export interface DownloadCatalogue {
	modules: DownloadModule[];
	release: ReleaseInfo;
	/** True when the sizes come from a module build on this machine. */
	measured: boolean;
	/**
	 * Size of every database once unpacked, or null when the sizes are of the
	 * plain files because this build has not been compressed.
	 */
	unpackedBytes: number | null;
}

const readJson = (path: string): unknown => {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
};

const readBuilds = (): Record<string, ModuleBuild> | null => {
	const file = readJson(BUILD_FILE) as {
		modules?: Record<string, ModuleBuild>;
	} | null;
	return file?.modules ?? null;
};

const databasesOf = (builds: Record<string, ModuleBuild>) =>
	Object.values(builds).flatMap((build) =>
		build.status === "built"
			? build.files.filter(({ format }) => format === "sqlite")
			: [],
	);

/**
 * The builds as the release lists them, or null when any database is not in
 * the record, as after a build that `pnpm data:dist` has not followed.
 */
const compressBuilds = (
	builds: Record<string, ModuleBuild>,
): Record<string, ModuleBuild> | null => {
	const files = (
		readJson(DOWNLOADS_RECORD) as {
			files?: Record<string, CompressedFile>;
		} | null
	)?.files;
	if (!files) return null;
	const compressed = Object.fromEntries(
		Object.entries(builds).map(([id, build]) => [
			id,
			compressedBuild(build, files),
		]),
	);
	const databases = databasesOf(compressed);
	return databases.length > 0 && databases.every(({ unpacked }) => unpacked)
		? compressed
		: null;
};

const readRelease = (): ReleaseInfo => {
	const tag = (readJson(RELEASE_FILE) as { tag?: string } | null)?.tag;
	const date = tag?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
	return { tag: tag ?? null, date, name: date ?? "dev" };
};

/**
 * Licence names per dataset and foundation part. The source `meta.json`
 * files give both when the sources are on this machine, as `pnpm data:dist`
 * reads them; otherwise the catalogue gives the datasets' licences, as the
 * API does, and the foundation parts show as not recorded.
 */
const licenceInput = async (): Promise<ModuleLicenceInput> => {
	if (existsSync(SOURCE)) {
		const { readDistFacts } = await import("@/scripts/build-dist.mts");
		const { licenceInputOf } = await import("@/scripts/dist-modules.mts");
		return licenceInputOf(readDistFacts(SOURCE));
	}
	try {
		const catalogue = await loadCatalogue();
		const names = new Map<string, string[]>();
		for (const { id, licence } of catalogue.datasets)
			if (licence)
				names.set(id, [...(names.get(id) ?? []), licence.name]);
		return { datasets: (id) => names.get(id) ?? [] };
	} catch {
		return { datasets: () => [] };
	}
};

const bytesOf = (
	build: ModuleBuild | undefined,
): Record<DownloadFormat, number | null> => {
	if (!build || build.status !== "built")
		return { sqlite: null, parquet: null };
	const sum = (format: string) => {
		const files = build.files.filter((file) => file.format === format);
		return files.length === 0
			? null
			: files.reduce((total, file) => total + file.bytes, 0);
	};
	return { sqlite: sum("sqlite"), parquet: sum("parquet") };
};

/**
 * The boundaries module is not built as a module yet. It would hold the
 * full-detail GeoParquet the map-resource build already makes, whichever
 * format is chosen for the tables, so those files give its size.
 */
const boundaryBytes = (): Record<DownloadFormat, number | null> => {
	const bytes = readBoundaryFiles()?.geoparquet.bytes || null;
	return { sqlite: bytes, parquet: bytes };
};

/** Every module a download can hold, with its licences and measured sizes. */
export const loadDownloadCatalogue = async (): Promise<DownloadCatalogue> => {
	const plain = readBuilds();
	const compressed = plain && compressBuilds(plain);
	const builds = compressed ?? plain;
	const manifests = buildModuleManifests(await licenceInput());
	const modules = manifests.map((manifest): DownloadModule => ({
		id: manifest.id,
		kind: manifest.kind,
		label: manifest.label,
		description: manifest.description,
		alwaysIncluded: manifest.alwaysIncluded,
		requires: manifest.requires.filter((id) => id !== "core"),
		datasetCount: manifest.datasets.length,
		licences:
			manifest.licences === null ||
			(manifest.kind === "foundation" && manifest.licences.length === 0)
				? null
				: manifest.licences.map((licence) => ({
						id: licence.id,
						name: licence.name,
						url: licence.url,
						commercialUse: licence.commercialUse,
						shareAlike: licence.shareAlike,
					})),
		bytes:
			manifest.id === "boundaries" && !builds?.[manifest.id]
				? boundaryBytes()
				: bytesOf(builds?.[manifest.id]),
	}));
	// Core first, then the other foundation parts, then the themes.
	const rank = (module: DownloadModule) =>
		module.alwaysIncluded ? 0 : module.kind === "foundation" ? 1 : 2;
	modules.sort((a, b) => rank(a) - rank(b));
	return {
		modules,
		release: readRelease(),
		measured: builds !== null,
		unpackedBytes:
			compressed &&
			databasesOf(compressed).reduce(
				(total, { unpacked }) => total + (unpacked?.bytes ?? 0),
				0,
			),
	};
};
