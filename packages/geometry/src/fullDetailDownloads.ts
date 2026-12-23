import { sha256 } from "@uk-data-atlas/artifacts";
import {
	buildSimplifiedDownload,
	type SimplifiedDownload,
} from "./tiles/node/index.ts";
import type { AreaGeometryCache } from "./areaGeometry.ts";
import {
	buildFullDetailParquet,
	buildFullDetailParquetAsync,
	type FullDetailDownload,
	type FullDetailRelease,
} from "./tiles/node/index.ts";

/**
 * What a download needs to know about a release: its publisher and licence for
 * the attribution, and the names of its areas. The loader's geography resolver
 * satisfies it.
 */
export type FullDetailReleaseSource = {
	boundaryRelease(
		geography: string,
		id: string,
	): { source: { publisher: string; licence: { name: string } } } | undefined;
	releaseAreas(
		geography: string,
		boundaryRelease: string,
	): Map<string, { code: string; name: string }> | undefined;
};

/** Bytes of built downloads kept for the next request. */
export const DEFAULT_FULL_DETAIL_CACHE_BYTES = 64 * 1024 * 1024;

export type FullDetailResult =
	| { status: "built"; body: Buffer }
	/** The release's areas or geometry are not what the build published. */
	| { status: "stale" }
	| { status: "unavailable" };

/** One download to build, as plain data another process can be sent. */
export type DownloadBuild = {
	release: FullDetailRelease;
	names: Map<string, string>;
	/** Absent for the full-detail GeoParquet. */
	download?: SimplifiedDownload;
};

/**
 * Builds a download outside this process. A build can need several
 * hundred megabytes of heap, so a server gives it a heap of its own.
 */
export type DownloadBuilder = (
	build: DownloadBuild,
) => Promise<Pick<FullDetailDownload, "body" | "contentHash"> | undefined>;

/** Build a download in this thread. */
export const buildDownload = async (
	cache: AreaGeometryCache,
	{ release, names, download }: DownloadBuild,
) => {
	if (!download) return buildFullDetailParquetAsync(cache, release, names);
	const body = buildSimplifiedDownload(cache, release, names, download);
	return body ? { body, contentHash: sha256(body) } : undefined;
};

type Request = [
	geography: string,
	boundaryRelease: string,
	topology: FullDetailRelease["topology"],
	contentHash: string,
	download?: SimplifiedDownload,
];

/**
 * Map downloads requested by routes. Servers use `build` to coalesce requests
 * and serialize generation across releases.
 */
export type FullDetailSource = {
	get(...request: Request): FullDetailResult;
	build?(...request: Request): Promise<FullDetailResult>;
	/** Downloads held, and their bytes, for a source that keeps them. */
	stats?(): { entries: number; bytes: number; maxBytes: number };
};

/**
 * Map downloads, built from the geometry store on request. The build publishes
 * each download's hash. A download that no longer matches it, because the store
 * or the area names
 * changed since, is refused rather than served under the old hash. The most
 * recent are kept, up to a byte budget, since a download is often retried or
 * fetched by several clients at once.
 */
export class FullDetailDownloads implements FullDetailSource {
	private readonly built = new Map<string, Buffer>();
	private readonly building = new Map<string, Promise<FullDetailResult>>();
	private bytes = 0;
	private queue: Promise<void> = Promise.resolve();

	private readonly cache: AreaGeometryCache;
	private readonly resolver: FullDetailReleaseSource;
	private readonly maxBytes: typeof DEFAULT_FULL_DETAIL_CACHE_BYTES;
	private readonly builder: DownloadBuilder;
	constructor(
		cache: AreaGeometryCache,
		resolver: FullDetailReleaseSource,
		maxBytes = DEFAULT_FULL_DETAIL_CACHE_BYTES,
		builder: DownloadBuilder = (build) => buildDownload(cache, build),
	) {
		this.cache = cache;
		this.resolver = resolver;
		this.maxBytes = maxBytes;
		this.builder = builder;
	}

	stats() {
		return {
			entries: this.built.size,
			bytes: this.bytes,
			maxBytes: this.maxBytes,
		};
	}

	/** A download already built, if it is still held. */
	held(...[geography, boundaryRelease, , contentHash]: Request) {
		const key = this.key(geography, boundaryRelease, contentHash);
		const body = this.built.get(key);
		if (!body) return undefined;
		this.built.delete(key);
		this.built.set(key, body);
		return { status: "built", body } as const;
	}

	/** The download, built here and now if it is not held. */
	get(...request: Request): FullDetailResult {
		const held = this.held(...request);
		if (held) return held;
		const release = this.release(...request);
		if (!release) return { status: "unavailable" };
		return this.keep(
			request,
			request[4]
				? this.simplified(release, request[4])
				: buildFullDetailParquet(
						this.cache,
						release.release,
						release.names,
					),
		);
	}

	/**
	 * The download, queued with other generation work. Callers asking for one
	 * already being built share that build.
	 */
	build(...request: Request): Promise<FullDetailResult> {
		const held = this.held(...request);
		if (held) return Promise.resolve(held);
		const [geography, boundaryRelease, , contentHash] = request;
		const key = this.key(geography, boundaryRelease, contentHash);
		const pending = this.building.get(key);
		if (pending) return pending;
		const started = this.queue
			.then(async (): Promise<FullDetailResult> => {
				// Read when the build starts, so a waiting build holds no names.
				const release = this.release(...request);
				if (!release) return { status: "unavailable" };
				return this.keep(
					request,
					await this.builder({ ...release, download: request[4] }),
				);
			})
			.finally(() => this.building.delete(key));
		this.queue = started.then(
			() => {},
			() => {},
		);
		this.building.set(key, started);
		return started;
	}

	private simplified(
		release: { release: FullDetailRelease; names: Map<string, string> },
		download: SimplifiedDownload,
	) {
		const body = buildSimplifiedDownload(
			this.cache,
			release.release,
			release.names,
			download,
		);
		return body ? { body, contentHash: sha256(body) } : undefined;
	}

	private key(geography: string, boundaryRelease: string, hash: string) {
		return `${geography}/${boundaryRelease}\u0000${hash}`;
	}

	private release(...[geography, boundaryRelease, topology]: Request) {
		const release = this.resolver.boundaryRelease(
			geography,
			boundaryRelease,
		);
		const areas = this.resolver.releaseAreas(geography, boundaryRelease);
		if (!release || !areas) return undefined;
		return {
			release: {
				geography,
				boundaryRelease,
				attribution: `Contains ${release.source.publisher} data, ${release.source.licence.name}`,
				topology,
			} satisfies FullDetailRelease,
			names: new Map(
				[...areas.values()].map((area) => [area.code, area.name]),
			),
		};
	}

	private keep(
		[geography, boundaryRelease, , contentHash]: Request,
		full: Pick<FullDetailDownload, "body" | "contentHash"> | undefined,
	): FullDetailResult {
		if (!full) return { status: "unavailable" };
		if (full.contentHash !== contentHash) return { status: "stale" };
		const key = this.key(geography, boundaryRelease, contentHash);
		if (full.body.length <= this.maxBytes && !this.built.has(key)) {
			while (this.bytes + full.body.length > this.maxBytes) {
				const oldest = this.built.keys().next().value!;
				this.bytes -= this.built.get(oldest)!.length;
				this.built.delete(oldest);
			}
			this.built.set(key, full.body);
			this.bytes += full.body.length;
		}
		return { status: "built", body: full.body };
	}
}
