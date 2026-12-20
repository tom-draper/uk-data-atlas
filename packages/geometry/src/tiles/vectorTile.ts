import { varint } from "./varint.ts";

/**
 * A Mapbox Vector Tile writer, enough of it to publish a boundary release.
 *
 * The format is protocol buffers, and the few field types a tile needs are
 * written here rather than pulled in as a dependency: varints, length-delimited
 * bytes, and packed repeated uint32 for the geometry commands. Only what a
 * polygon layer uses is implemented, so an unsupported value type is refused
 * rather than silently dropped.
 *
 * Specification: Mapbox Vector Tile 2.1. Field numbers below are that schema's.
 */

/** Tile-local coordinates run 0 to `extent` across the tile, y downwards. */
export const TILE_EXTENT = 4096;

const encoder = new TextEncoder();
const MAX_CACHED_STRINGS = 4096;
const MAX_CACHED_STRING_LENGTH = 128;

/** Reused for each feature and tile. Length-delimited fields copy byte ranges. */
class TileBytes {
	private buffer = new Uint8Array(256);
	length = 0;

	private reserve(count: number) {
		const required = this.length + count;
		if (required <= this.buffer.length) return;
		const buffer = new Uint8Array(
			Math.max(required, this.buffer.length * 2),
		);
		buffer.set(this.buffer);
		this.buffer = buffer;
	}

	varint(value: number) {
		while (value > 0x7f) {
			this.reserve(1);
			this.buffer[this.length++] = (value & 0x7f) | 0x80;
			value = Math.floor(value / 128);
		}
		this.reserve(1);
		this.buffer[this.length++] = value;
	}

	delta(x: number, y: number) {
		// Most steps along a boundary fit in one byte per axis.
		if (x >= 0 && x <= 0x7f && y >= 0 && y <= 0x7f) {
			this.reserve(2);
			this.buffer[this.length++] = x;
			this.buffer[this.length++] = y;
		} else {
			this.varint(x);
			this.varint(y);
		}
	}

	uint32(field: number, value: number) {
		this.varint(field * 8);
		this.varint(value);
	}

	append(bytes: Uint8Array) {
		this.reserve(bytes.length);
		this.buffer.set(bytes, this.length);
		this.length += bytes.length;
	}

	bytes(field: number, bytes: Uint8Array) {
		this.varint(field * 8 + 2);
		this.varint(bytes.length);
		this.append(bytes);
	}

	view() {
		return this.buffer.subarray(0, this.length);
	}

	wrap(field: number) {
		const prefix = [field * 8 + 2];
		varint(this.length, prefix);
		const bytes = new Uint8Array(prefix.length + this.length);
		bytes.set(prefix);
		bytes.set(this.view(), prefix.length);
		return bytes;
	}
}

/** Signed tile coordinates travel zigzagged, so a small negative stays small. */
const zigzag = (value: number) => (value << 1) ^ (value >> 31);

const MOVE_TO = 1;
const LINE_TO = 2;
const CLOSE_PATH = 7;
const command = (id: number, count: number) => id | (count << 3);

export type TileFeature = {
	/** Stable within the resource, so a renderer can hold state against it. */
	id: number;
	/** Rings in tile coordinates: the outer ring first, then any holes. */
	rings: Array<Array<[number, number]>>;
	properties: Record<string, string | number>;
};

/**
 * The geometry commands for one polygon feature.
 *
 * Every ring is a MoveTo to its first point, a LineTo through the rest and a
 * ClosePath, with each coordinate written as the step from the one before it.
 * The closing repeat of the first coordinate is dropped: ClosePath is what
 * closes a ring here.
 */
const polygonGeometry = (rings: TileFeature["rings"], geometry: TileBytes) => {
	geometry.length = 0;
	let x = 0;
	let y = 0;
	for (const ring of rings) {
		const first = ring[0];
		const last = ring[ring.length - 1];
		const closed =
			first && last && first[0] === last[0] && first[1] === last[1];
		const count = closed && ring.length > 1 ? ring.length - 1 : ring.length;
		if (count < 3) continue;
		geometry.varint(command(MOVE_TO, 1));
		geometry.delta(zigzag(first![0] - x), zigzag(first![1] - y));
		x = first![0];
		y = first![1];
		geometry.varint(command(LINE_TO, count - 1));
		for (let index = 1; index < count; index += 1) {
			const point = ring[index]!;
			geometry.delta(zigzag(point[0] - x), zigzag(point[1] - y));
			x = point[0];
			y = point[1];
		}
		geometry.varint(command(CLOSE_PATH, 1));
	}
};

const writeValue = (
	entry: number,
	into: TileBytes,
	double: DataView,
	doubleBytes: Uint8Array,
) => {
	if (!Number.isInteger(entry)) {
		// double_value, field 3, wire type 1: eight little-endian bytes.
		into.varint(3 * 8 + 1);
		double.setFloat64(0, entry, true);
		into.append(doubleBytes);
	} else if (entry < 0) {
		// sint_value, field 6, zigzagged like a tile coordinate.
		into.uint32(6, zigzag(entry));
	} else {
		// uint_value, field 5.
		into.uint32(5, entry);
	}
};

const cachedStringField = (
	cache: Map<string, Uint8Array>,
	text: string,
	field: 3 | 4,
	scratch: TileBytes,
) => {
	const cached = cache.get(text);
	if (cached) return cached;
	scratch.length = 0;
	if (field === 3) scratch.bytes(3, encoder.encode(text));
	else scratch.bytes(1, encoder.encode(text));
	const bytes = field === 3 ? scratch.view().slice() : scratch.wrap(4);
	if (text.length <= MAX_CACHED_STRING_LENGTH) {
		if (cache.size === MAX_CACHED_STRINGS) cache.clear();
		cache.set(text, bytes);
	}
	return bytes;
};

/**
 * One layer of polygon features as a complete tile.
 *
 * Property keys and values are pooled across the layer, which is what keeps a
 * tile small when every feature carries the same handful of fields, and each
 * feature refers to them by position.
 */
export const tileEncoder = (layerName: string) => {
	const layer = new TileBytes();
	layer.bytes(1, encoder.encode(layerName));
	const header = layer.view().slice();
	layer.length = 0;
	layer.uint32(5, TILE_EXTENT);
	layer.uint32(15, 2); // version
	const footer = layer.view().slice();

	// The encoded fields are independent of their indexes in each tile.
	const keys = new Map<string, Uint8Array>();
	const strings = new Map<string, Uint8Array>();
	const featureBlock = new TileBytes();
	const tags = new TileBytes();
	const geometry = new TileBytes();
	const doubleBytes = new Uint8Array(8);
	const double = new DataView(doubleBytes.buffer);

	return (features: TileFeature[]): Uint8Array => {
		const keyIndex = new Map<string, number>();
		const valueIndex = new Map<string | number, number>();
		layer.length = 0;
		layer.append(header);

		for (const feature of features) {
			polygonGeometry(feature.rings, geometry);
			if (geometry.length === 0) continue;
			featureBlock.length = 0;
			featureBlock.uint32(1, feature.id);

			tags.length = 0;
			for (const key in feature.properties) {
				if (!Object.hasOwn(feature.properties, key)) continue;
				const entry = feature.properties[key]!;
				let atKey = keyIndex.get(key);
				if (atKey === undefined) {
					atKey = keyIndex.size;
					keyIndex.set(key, atKey);
				}
				let atValue = valueIndex.get(entry);
				if (atValue === undefined) {
					atValue = valueIndex.size;
					valueIndex.set(entry, atValue);
				}
				tags.varint(atKey);
				tags.varint(atValue);
			}
			if (tags.length > 0) featureBlock.bytes(2, tags.view());
			featureBlock.uint32(3, 3); // GeomType.POLYGON
			featureBlock.bytes(4, geometry.view());
			layer.bytes(2, featureBlock.view());
		}

		for (const key of keyIndex.keys())
			layer.append(cachedStringField(keys, key, 3, featureBlock));
		for (const entry of valueIndex.keys()) {
			if (typeof entry === "string") {
				layer.append(
					cachedStringField(strings, entry, 4, featureBlock),
				);
			} else {
				featureBlock.length = 0;
				writeValue(entry, featureBlock, double, doubleBytes);
				layer.bytes(4, featureBlock.view());
			}
		}
		layer.append(footer);
		return layer.wrap(3);
	};
};

export const encodeTile = (layerName: string, features: TileFeature[]) =>
	tileEncoder(layerName)(features);
