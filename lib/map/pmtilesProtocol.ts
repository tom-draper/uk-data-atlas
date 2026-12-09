import { PMTiles, Protocol } from "pmtiles";

/** The one PMTiles protocol the map reads every archive through. */
export const pmtilesProtocol = new Protocol();

/**
 * Reads an archive's header, root directory and leaf directories ahead of the
 * map, into the cache the map reads them from, so a source added later starts
 * on its tiles. Most archives keep their tile index in leaves, which a cold
 * read would otherwise fetch between the header and the first tile. The leaves
 * of a boundary archive total about 25 KB. `url` is the archive's absolute
 * URL, as the map is given it after `pmtiles://`.
 */
export async function prefetchPMTiles(url: string): Promise<void> {
	let archive = pmtilesProtocol.get(url);
	if (!archive) {
		archive = new PMTiles(url);
		pmtilesProtocol.add(archive);
	}
	const { cache, source } = archive;
	const header = await archive.getHeader();
	const root = await cache.getDirectory(
		source,
		header.rootDirectoryOffset,
		header.rootDirectoryLength,
		header,
	);
	// A run length of zero marks an entry that points at a leaf directory.
	await Promise.all(
		root
			.filter((entry) => entry.runLength === 0)
			.map((entry) =>
				cache.getDirectory(
					source,
					header.leafDirectoryOffset + entry.offset,
					entry.length,
					header,
				),
			),
	);
}
