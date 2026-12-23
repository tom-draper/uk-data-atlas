import {
	type LookupFormat,
	type LookupTable,
	renderLookupGzip,
} from "./lookupExports.ts";

/** A smaller lookup is rendered in passing, as any other answer is. */
export const QUEUED_LOOKUP_BYTES = 256 * 1024;

/** Rendered lookups held gzipped at once; the largest is a few megabytes. */
const DEFAULT_LOOKUP_CACHE_BYTES = 16 * 1024 * 1024;

/** A rendered lookup, gzipped, with the size and hash of its text. */
export type RenderedLookup = {
	gzip: Buffer;
	gzipBytes: number;
	bytes: number;
	contentHash: string;
};

export type LookupRequest = {
	/** Reads the table, or nothing when its source artifact is unavailable. */
	table: () => LookupTable | undefined;
	format: LookupFormat;
	/** The manifest's entry, whose hash the rendered text has to match. */
	listed: { bytes: number; contentHash: string };
};

export type LookupSource = {
	get(request: LookupRequest): RenderedLookup | undefined;
	render?(request: LookupRequest): Promise<RenderedLookup | undefined>;
};

/**
 * Renders large lookups one at a time, giving way to other requests between
 * chunks. Sixteen at once would each hold a table and its text. The most
 * recently used stay in memory, gzipped.
 */
export class LookupDownloads implements LookupSource {
	private readonly held = new Map<string, RenderedLookup>();
	private heldBytes = 0;
	private readonly rendering = new Map<
		string,
		Promise<RenderedLookup | undefined>
	>();
	private queue: Promise<unknown> = Promise.resolve();
	private readonly maxBytes: number;

	constructor(maxBytes = DEFAULT_LOOKUP_CACHE_BYTES) {
		this.maxBytes = maxBytes;
	}

	get({ listed }: LookupRequest) {
		const held = this.held.get(listed.contentHash);
		if (held) {
			this.held.delete(listed.contentHash);
			this.held.set(listed.contentHash, held);
		}
		return held;
	}

	render(request: LookupRequest): Promise<RenderedLookup | undefined> {
		const held = this.get(request);
		if (held) return Promise.resolve(held);
		const key = request.listed.contentHash;
		const pending = this.rendering.get(key);
		if (pending) return pending;
		const started = this.queue
			.then(() => this.build(request))
			.finally(() => this.rendering.delete(key));
		this.queue = started.catch(() => {});
		this.rendering.set(key, started);
		return started;
	}

	private async build({ table, format, listed }: LookupRequest) {
		const source = table();
		if (!source) return undefined;
		const { gzip, contentHash } = await renderLookupGzip(source, format);
		if (contentHash !== listed.contentHash) return undefined;
		const body: RenderedLookup = {
			gzip,
			gzipBytes: gzip.length,
			bytes: listed.bytes,
			contentHash,
		};
		if (gzip.length > this.maxBytes) return body;
		this.held.set(contentHash, body);
		this.heldBytes += gzip.length;
		for (const [key, oldest] of this.held) {
			if (this.heldBytes <= this.maxBytes) break;
			this.held.delete(key);
			this.heldBytes -= oldest.gzipBytes;
		}
		return body;
	}
}
