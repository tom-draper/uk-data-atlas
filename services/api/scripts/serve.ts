import { resolve as resolveRepositoryRoot } from "node:path";
import cluster from "node:cluster";
import { createServer } from "node:http";
import { LookupDownloads } from "@uk-data-atlas/areas";
import { onDatabaseReplaced } from "@uk-data-atlas/atlas-db";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDownloadBuilder } from "../src/mapResources/downloadBuilder";
import {
	createWorkerBuildSlot,
	installPrimaryBuildSlot,
} from "../src/mapResources/buildSlot";
import {
	createWorkerMetrics,
	installPrimaryMetrics,
} from "../src/usage/clusterMetrics";
import { createApiServer, readApiCatalogues } from "../src/server";
import { DEFAULT_POSTCODE_GEOGRAPHIES } from "../src/places/postcodeRoutes";
import { validateCacheRelease } from "../src/cacheRelease";
import {
	errorFields,
	requestErrorFields,
	jsonLog,
	readServeConfiguration,
} from "../src/serverOptions";

const apiRoot = resolve(
	process.env.ATLAS_API_ROOT ??
		resolve(dirname(fileURLToPath(import.meta.url)), ".."),
);
const log = jsonLog();
const configuration = readServeConfiguration(process.env, log);

let cacheFailure: Error | undefined;
try {
	validateCacheRelease(resolve(apiRoot, "../.."));
} catch (error) {
	cacheFailure = error instanceof Error ? error : new Error(String(error));
}

if (cacheFailure) {
	const failure = cacheFailure;
	log({
		level: "error",
		event: "cache.release_mismatch",
		error: errorFields(failure),
	});
	createServer((_request, response) => {
		response.writeHead(503, { "content-type": "application/json" });
		response.end(
			JSON.stringify({
				status: "not-ready",
				error: failure.message,
				cause: String(failure.cause),
			}),
		);
	}).listen(configuration.port, configuration.host);
} else if (cluster.isPrimary && configuration.workers > 1) {
	installPrimaryMetrics();
	installPrimaryBuildSlot();
	let stopping = false;
	for (let index = 0; index < configuration.workers; index++) cluster.fork();
	cluster.on("exit", (worker, code, signal) => {
		log({
			level: stopping ? "info" : "error",
			event: "worker.exited",
			pid: worker.process.pid,
			code,
			signal,
		});
		if (stopping) {
			if (Object.keys(cluster.workers ?? {}).length === 0)
				process.exit(0);
		} else {
			setTimeout(() => {
				if (!stopping) cluster.fork();
			}, 1000);
		}
	});
	const stop = () => {
		if (stopping) return;
		stopping = true;
		for (const worker of Object.values(cluster.workers ?? {}))
			worker?.process.kill("SIGTERM");
		setTimeout(
			() => {
				for (const worker of Object.values(cluster.workers ?? {}))
					worker?.process.kill("SIGKILL");
				process.exit(0);
			},
			(configuration.shutdownGraceSeconds + 1) * 1000,
		).unref();
	};
	process.once("SIGTERM", stop);
	process.once("SIGINT", stop);
} else {
	startWorker();
}

function startWorker() {
	let serving = false;
	// Once requests can run, even a detached task's exception may carry input.
	// Keep startup diagnostics for configuration and catalogue failures.
	const fatalErrorFields = (error: unknown) =>
		serving ? requestErrorFields(error) : errorFields(error);
	process.on("uncaughtException", (error) => {
		log({
			level: "error",
			event: "process.uncaught",
			error: fatalErrorFields(error),
		});
		process.exit(1);
	});
	process.on("unhandledRejection", (reason) => {
		log({
			level: "error",
			event: "process.unhandled",
			error: fatalErrorFields(reason),
		});
		process.exit(1);
	});

	// Reads follow a replaced database file, but the catalogues were loaded
	// from the old one. Say so, so the worker gets restarted onto the new release.
	onDatabaseReplaced((path) =>
		log({
			level: "warn",
			event: "database.replaced",
			path,
			fix: "restart the server to load the new release",
		}),
	);
	const loading = performance.now();
	const catalogues = readApiCatalogues(
		resolveRepositoryRoot(apiRoot, "../.."),
		{
			mapAssetBaseUrl: configuration.mapAssetBaseUrl,
			mapTileBaseUrl: configuration.mapTileBaseUrl,
			geometryCacheReleases: configuration.geometryCacheReleases,
			downloadBuilder: createDownloadBuilder(
				resolveRepositoryRoot(apiRoot, "../.."),
				new URL("./build-download.mjs", import.meta.url),
				cluster.isWorker ? createWorkerBuildSlot() : undefined,
			),
			crosswalkCacheBytes: configuration.crosswalkCacheBytes,
			observationCacheBytes: configuration.observationCacheBytes,
			onStaleCompiledGeometry: (release, path) =>
				log({
					level: "error",
					event: "geometry.store_stale",
					release,
					path,
					fix: "pnpm data:build --only geometry-store",
				}),
			terrainRemoteEndpoint: configuration.terrainRemoteEndpoint,
			terrainCoverageEndpoint: configuration.terrainCoverageEndpoint,
			terrainRemoteTimeoutMs: configuration.terrainRemoteTimeoutMs,
			terrainRemoteConcurrency: configuration.terrainRemoteConcurrency,
		},
	);
	// A postcode lookup without an explicit geography reads these three releases.
	// Warm their compact store metadata and prebuilt spatial indexes before this
	// process starts listening, so readiness never advertises a cold first lookup.
	catalogues.areaGeometryCache?.warm(
		DEFAULT_POSTCODE_GEOGRAPHIES.flatMap((geography) => {
			const selected = catalogues.geographyResolver.selectReleaseForDate(
				geography,
				"9999-12",
			);
			return selected?.status === "selected"
				? [[geography, selected.selected.id] as const]
				: [];
		}),
	);
	const collector = cluster.isWorker
		? createWorkerMetrics(() => server.metrics.render())
		: undefined;
	const server = createApiServer(
		{ ...catalogues, lookupDownloads: new LookupDownloads() },
		{ ...configuration.server, collectMetrics: collector?.collect },
	);
	server.once("close", () => collector?.close());

	server.listen(configuration.port, configuration.host, () => {
		serving = true;
		log({
			level: "info",
			event: "server.listening",
			url: `http://${configuration.host}:${configuration.port}/v1`,
			atlasRelease: catalogues.atlasRelease.releaseId,
			loadSeconds: Math.round(performance.now() - loading) / 1000,
			rateLimit: configuration.server.rateLimit ?? null,
			geometryCacheReleases: configuration.geometryCacheReleases,
			crosswalkCacheBytes: configuration.crosswalkCacheBytes,
			observationCacheBytes: configuration.observationCacheBytes,
			usage: configuration.server.usage?.directory ?? "off",
			metrics:
				configuration.server.metrics === undefined
					? "off"
					: configuration.server.metrics === "open"
						? "open"
						: "token",
		});
	});

	// On SIGTERM the server reports not ready, stops accepting connections and
	// finishes the requests it holds. Whatever is still open after the grace
	// period is closed, so a stuck client cannot hold up a deployment.
	const shutdown = (signal: string) => {
		log({ level: "info", event: "server.draining", signal });
		server.beginDrain();
		server.close(() => {
			log({ level: "info", event: "server.closed" });
			process.exit(0);
		});
		setTimeout(() => {
			server.closeAllConnections();
			server.flushUsage();
			log({ level: "warn", event: "server.forced-close" });
			process.exit(0);
		}, configuration.shutdownGraceSeconds * 1000).unref();
	};
	process.once("SIGTERM", () => shutdown("SIGTERM"));
	process.once("SIGINT", () => shutdown("SIGINT"));
}
