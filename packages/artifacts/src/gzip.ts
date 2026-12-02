import { gzipSync, type ZlibOptions } from "node:zlib";

// The gzip header's OS byte (the tenth) names the platform that wrote it, so
// macOS would write 19 where Linux writes 3, and the same content would hash
// differently. Pinning it to Unix keeps a file's bytes the same on every host.
const GZIP_OS_BYTE = 9;
const GZIP_OS_UNIX = 3;

/** Set a gzip member's OS byte to Unix, in place. */
export const pinGzipOs = (gzipped: Buffer): Buffer => {
	gzipped[GZIP_OS_BYTE] = GZIP_OS_UNIX;
	return gzipped;
};

/** Gzip whose bytes depend only on the input and options, not the host. */
export const stableGzip = (
	body: string | Buffer,
	options?: ZlibOptions,
): Buffer => pinGzipOs(gzipSync(body, options));
