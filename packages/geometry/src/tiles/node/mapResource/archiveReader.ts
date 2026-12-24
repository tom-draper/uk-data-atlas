import { fstatSync, openSync, readSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { tileId } from "../../pmtiles.ts";

/**
 * Reading tiles back out of a published archive, for the server to answer a
 * tile request from.
 *
 * The header and directories are read once and held decoded; a tile's bytes
 * are read from the file when asked for. Every boundary release has an
 * archive, together far more than the server should hold in memory, while a
 * directory is a small fraction of its archive.
 */

/**
 * A directory's entries by column. Every open archive keeps its root, and an
 * object per entry takes several times the memory of the numbers in it.
 */
type Directory = {
	tileIds: Float64Array;
	offsets: Float64Array;
	lengths: Uint32Array;
	/** How many consecutive ids an entry answers; 0 means it points at a leaf. */
	runLengths: Uint32Array;
};

const readDirectory = (block: Buffer): Directory => {
	let at = 0;
	const varint = () => {
		let value = 0;
		let shift = 1;
		for (;;) {
			const byte = block[at]!;
			at += 1;
			value += (byte & 0x7f) * shift;
			if ((byte & 0x80) === 0) return value;
			shift *= 128;
		}
	};
	const count = varint();
	const tileIds = new Float64Array(count);
	const offsets = new Float64Array(count);
	const lengths = new Uint32Array(count);
	const runLengths = new Uint32Array(count);
	let id = 0;
	for (let index = 0; index < count; index += 1) {
		id += varint();
		tileIds[index] = id;
	}
	for (let index = 0; index < count; index += 1) runLengths[index] = varint();
	for (let index = 0; index < count; index += 1) lengths[index] = varint();
	for (let index = 0; index < count; index += 1) {
		const value = varint();
		offsets[index] =
			value === 0 && index > 0
				? offsets[index - 1]! + lengths[index - 1]!
				: value - 1;
	}
	return { tileIds, offsets, lengths, runLengths };
};

/** The last entry starting at or before the wanted id, by bisection. */
const covering = ({ tileIds }: Directory, wanted: number) => {
	let low = 0;
	let high = tileIds.length - 1;
	let found = -1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		if (tileIds[middle]! <= wanted) {
			found = middle;
			low = middle + 1;
		} else high = middle - 1;
	}
	return found;
};

export type MapArchive = {
	bytes: number;
	minZoom: number;
	maxZoom: number;
	/** Where the archive is, for a caller downloading it rather than one tile. */
	path: string;
	/** One tile's bytes, still gzipped as the archive stores them. */
	tile: (z: number, x: number, y: number) => Buffer | undefined;
};

export const openArchive = (path: string): MapArchive => {
	const descriptor = openSync(path, "r");
	const bytes = fstatSync(descriptor).size;
	const read = (at: number, length: number) => {
		const buffer = Buffer.alloc(length);
		readSync(descriptor, buffer, 0, length, at);
		return buffer;
	};
	const header = read(0, Math.min(127, bytes));
	if (header.subarray(0, 7).toString("ascii") !== "PMTiles")
		throw new Error(`${path} is not a PMTiles archive.`);
	if (header.readUInt8(7) !== 3)
		throw new Error(`${path} is not a version 3 PMTiles archive.`);
	const offset = (at: number) => Number(header.readBigUInt64LE(at));
	const rootOffset = offset(8);
	const rootLength = offset(16);
	const leafOffset = offset(40);
	const dataOffset = offset(56);
	const minZoom = header.readUInt8(100);
	const maxZoom = header.readUInt8(101);

	const root = readDirectory(gunzipSync(read(rootOffset, rootLength)));
	const leaves = new Map<number, Directory>();

	const tile = (z: number, x: number, y: number) => {
		if (z < minZoom || z > maxZoom) return undefined;
		let wanted: number;
		try {
			wanted = tileId(z, x, y);
		} catch {
			return undefined;
		}
		let directory = root;
		// A root entry may point at a leaf directory, which may not point at
		// another: two levels is all the archive is ever built with.
		for (let depth = 0; depth < 3; depth += 1) {
			const found = covering(directory, wanted);
			if (found < 0) return undefined;
			const start = directory.offsets[found]!;
			const length = directory.lengths[found]!;
			const runLength = directory.runLengths[found]!;
			if (runLength > 0)
				return wanted < directory.tileIds[found]! + runLength
					? read(dataOffset + start, length)
					: undefined;
			let leaf = leaves.get(start);
			if (!leaf) {
				leaf = readDirectory(
					gunzipSync(read(leafOffset + start, length)),
				);
				leaves.set(start, leaf);
			}
			directory = leaf;
		}
		return undefined;
	};

	return { bytes, minZoom, maxZoom, path, tile };
};
