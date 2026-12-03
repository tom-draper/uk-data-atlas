import { sha256Hex } from "../lib/hash.ts";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
	AreaGeometryCache,
	compiledGeometryFile,
	type GeometrySourceLookup,
} from "@uk-data-atlas/geometry";
import { releaseKey } from "@uk-data-atlas/geography";
import { readGeometrySourceLookup } from "@uk-data-atlas/geometry";
import { geometrySubstitution } from "@uk-data-atlas/geometry";
import { encodeGeometryStore } from "@uk-data-atlas/geometry";
import {
	compileGeometryValidity,
	roundKeepingValidity,
} from "./compileGeometryValidity.ts";
import {
	apiRootOf,
	artifactDirectory,
	formatBytes,
	formatDuration,
} from "@uk-data-atlas/atlas-db";
import { hashFile } from "../lib/fileHashCache.ts";
import { readJsonSync } from "../lib/json.ts";
import { SyncWorkerPool, workerCount } from "../lib/syncWorkerPool.ts";

/**
 * Compile every registered boundary release into the geometry store the
 * server reads areas from: WGS84, corrected, with each area's envelope, and
 * read without parsing (see src/geometryStore.ts).
 *
 * A release is kept when neither its registered source nor the code that
 * compiles it has changed; `geometry-store/build-state.json` records the key
 * each file was written under, saved after each one, so a stopped build
 * resumes where it was.
 */

/** The code a compiled release depends on: a change to any rebuilds them all. */
const COMPILER_SOURCES = [
	"pipeline/src/maps/buildGeometryStore.ts",
	"pipeline/src/maps/geometryStoreWorker.ts",
	"pipeline/src/maps/compileGeometryValidity.ts",
	"packages/geometry/src/areaGeometry.ts",
	"packages/geometry/src/geoJsonProperties.ts",
	"packages/geometry/src/geometryStore.ts",
	"packages/geography/src/geometryValidity.ts",
	"packages/geography/src/geometrySpatialIndex.ts",
	"packages/geometry/src/geometrySubstitution.ts",
	"packages/geometry/src/gridOffset.ts",
	"packages/geography/src/packedGeometry.ts",
	"packages/geography/src/coordinates/reprojection.ts",
	"packages/geography/src/geometryPointContainment.ts",
	"packages/geography/src/geometryPositions.ts",
	"packages/geography/src/geometryTypes.ts",
	"packages/geography/src/areaDistance.ts",
	"packages/geometry/src/borders.ts",
	"packages/geometry/src/spatialQueries.ts",
	"packages/geometry/src/shapefile/dbf.ts",
	"packages/geography/src/geometryProvenance.ts",
	"packages/geometry/src/shapefile/shapefile.ts",
	"packages/geography/src/geometrySubstitutions.ts",
];

export type GeometryStoreJob = {
	geography: string;
	boundaryRelease: string;
	partialPath: string;
};

export const createGeometryStoreCompiler = (
	root: string,
	sources: GeometrySourceLookup,
) => {
	const cache = new AreaGeometryCache(
		root,
		sources,
		1,
		undefined,
		undefined,
		roundKeepingValidity,
	);
	return ({ geography, boundaryRelease, partialPath }: GeometryStoreJob) => {
		const started = performance.now();
		const body = encodeGeometryStore(
			sources.get(releaseKey(geography, boundaryRelease))!,
			cache.compile(geography, boundaryRelease),
			compileGeometryValidity,
		);
		writeFileSync(partialPath, body);
		return { bytes: body.length, elapsed: performance.now() - started };
	};
};

export const buildGeometryStore = (
	root: string,
	log: (line: string) => void = () => {},
) => {
	const sources = readGeometrySourceLookup(root);
	const directory = join(artifactDirectory(root), "geometry-store");
	mkdirSync(directory, { recursive: true });
	const compiler = sha256Hex(
		[
			readFileSync(join(apiRootOf(root), "package.json"), "utf8"),
			...COMPILER_SOURCES.map((path) =>
				readFileSync(join(root, path), "utf8"),
			),
		].join("\0"),
	);
	const statePath = join(directory, "build-state.json");
	const previous: Record<string, string> =
		process.env.DATA_BUILD_NO_CACHE !== "1" && existsSync(statePath)
			? readJsonSync(statePath)
			: {};
	const state: Record<string, string> = {};
	const saveState = () =>
		writeFileSync(statePath, JSON.stringify(state, null, "\t") + "\n");
	// Grid offsets are read from data/source/boundaries rather than named by hash in
	// the source entry, so their files are part of every key too.
	const boundaries = join(root, "data/source", "boundaries");
	const offsets = sha256Hex(
		readdirSync(boundaries)
			.filter((name) => name.endsWith(".json"))
			.sort()
			.map(
				(name) =>
					`${name}\0${readFileSync(join(boundaries, name), "utf8")}`,
			)
			.join("\0"),
	);
	const written = new Set<string>();
	const pending: Array<{
		identity: string;
		key: string;
		geometry: GeometryStoreJob;
		path: string;
	}> = [];
	const attributeHash = (input: string | undefined) => {
		if (!input || !/\.shp$/i.test(input)) return undefined;
		const path = join(
			root,
			"data/source",
			input.replace(/\.shp$/i, ".dbf"),
		);
		return existsSync(path) ? hashFile(path) : null;
	};
	for (const [identity, source] of sources) {
		const [geography, boundaryRelease] = identity.split("/") as [
			string,
			string,
		];
		const file = compiledGeometryFile(geography, boundaryRelease);
		written.add(file);
		// A substitution takes areas from another release, whose source is
		// part of this one's.
		const donors = (source.substitutions ?? []).map((id) => {
			const { donor } = geometrySubstitution(id);
			return sources.get(
				releaseKey(donor.geography, donor.boundaryRelease),
			);
		});
		const key = sha256Hex(
			JSON.stringify({
				compiler,
				offsets,
				source,
				donors,
				attributes: attributeHash(source.input),
				donorAttributes: donors.map((donor) =>
					attributeHash(donor?.input),
				),
			}),
		);
		if (previous[identity] === key && existsSync(join(directory, file))) {
			state[identity] = key;
			continue;
		}
		const path = join(directory, file);
		pending.push({
			identity,
			key,
			geometry: {
				geography,
				boundaryRelease,
				partialPath: `${path}.partial`,
			},
			path,
		});
	}
	const compile = createGeometryStoreCompiler(root, sources);
	const memoryMb = Number(process.env.ATLAS_GEOMETRY_STORE_MEMORY_MB ?? 4096);
	const workers = Math.min(
		pending.length,
		memoryMb >= 3072 ? 2 : 1,
		workerCount("ATLAS_GEOMETRY_STORE_JOBS", 1),
	);
	const pool =
		workers > 1
			? new SyncWorkerPool<GeometryStoreJob, ReturnType<typeof compile>>(
					new URL("./geometryStoreWorker.ts", import.meta.url),
					workers,
					{ root },
				)
			: undefined;
	try {
		const tickets = pending.map(({ geometry }) => pool?.submit(geometry));
		for (const [
			index,
			{ identity, key, geometry, path },
		] of pending.entries()) {
			const ticket = tickets[index];
			const { bytes, elapsed } =
				ticket === undefined ? compile(geometry) : pool!.take(ticket);
			// The server never sees a partial geometry file.
			renameSync(geometry.partialPath, path);
			state[identity] = key;
			saveState();
			log(
				`${identity}: ${formatBytes(bytes)} in ${formatDuration(elapsed)}`,
			);
		}
	} finally {
		pool?.close();
	}
	for (const name of readdirSync(directory))
		if (name !== "build-state.json" && !written.has(name))
			rmSync(join(directory, name));
	saveState();
	return { directory, releases: sources.size, compiled: pending.length };
};
