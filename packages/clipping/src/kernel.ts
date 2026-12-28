import { KERNEL } from "./kernelWasm.ts";
import type {
	MultiPolygon,
	Pair,
	Polygon,
	Ring,
} from "@uk-data-atlas/geography";

export type Geometry = Polygon | MultiPolygon;

export type ClippingOperation = "union" | "intersection" | "xor" | "difference";

/** A failure polygon-clipping also reports, in its words. */
export class ClippingError extends Error {
	/** Set when the sweep would otherwise have gone round for ever. */
	readonly code?: "POLYGON_CLIPPING_SWEEP_CYCLE";
	constructor(message: string, code?: "POLYGON_CLIPPING_SWEEP_CYCLE") {
		super(message);
		if (code) this.code = code;
	}
}

const INVALID_INPUT = "Input geometry is not a valid Polygon or MultiPolygon";

// In the order kernel.c numbers them. The library also gives a segment's
// number, which depends on every clip before it and so is left out.
const FAILURES: Record<
	number,
	(ax: number, ay: number, bx: number, by: number) => string
> = {
	1: () => INVALID_INPUT,
	2: (x, y) => `Tried to create degenerate segment at [${x}, ${y}]`,
	3: (ax, ay, bx, by) =>
		`Unable to find segment [${ax}, ${ay}] -> [${bx}, ${by}] in SweepLine tree.`,
	4: () => "Sweep traversal revisited a consumed segment.",
	5: (ax, ay, bx, by) =>
		`Unable to complete output ring starting at [${ax}, ${ay}]. Last matching segment found ends at [${bx}, ${by}].`,
	6: () =>
		"Infinite loop when putting segment endpoints in a priority queue (queue size too big).",
	7: () =>
		"Infinite loop when passing sweep line over endpoints (queue size too big).",
	8: () =>
		"Infinite loop when passing sweep line over endpoints (too many sweep line segments).",
	9: () => "Cannot read properties of null (reading 'slice')",
	10: () => "Cannot read properties of null (reading 'length')",
	11: () => "Maximum call stack size exceeded",
	12: () => "The clip needs more memory than it can have.",
	13: () => "The sweep line splits the same edges without end.",
};
const SWEEP_CYCLE = 4;

const OPERATIONS: Record<ClippingOperation, number> = {
	union: 0,
	intersection: 1,
	xor: 2,
	difference: 3,
};

// Only the DOM library types this, which packages that clip need not load.
declare const WebAssembly: {
	Module: new (bytes: Uint8Array) => object;
	Instance: new (module: object, imports: object) => { exports: unknown };
};

type Kernel = {
	memory: { buffer: ArrayBuffer };
	__stack_pointer: { value: number };
	reserveInput(length: number): number;
	clip(
		operation: number,
		input: number,
		geometries: number,
		vertices: number,
	): number;
	outputLength(): number;
};

let compiled: object | undefined;
let kernel: Kernel | undefined;

const loadKernel = () => {
	compiled ??= new WebAssembly.Module(Buffer.from(KERNEL, "base64"));
	return new WebAssembly.Instance(compiled, {
		env: {
			fail(code: number, a: number, b: number, c: number, d: number) {
				throw new ClippingError(
					FAILURES[code]!(a, b, c, d),
					code === SWEEP_CYCLE
						? "POLYGON_CLIPPING_SWEEP_CYCLE"
						: undefined,
				);
			},
		},
	}).exports as Kernel;
};

/**
 * The memory this thread's kernel holds. It never shrinks: only ending the
 * thread gives it back promptly, as the garbage collector is in no hurry to
 * free an instance that is merely dropped.
 */
export const kernelBytes = () => kernel?.memory.buffer.byteLength ?? 0;

/**
 * A multipolygon as doubles: its number of polygons, then for each its
 * number of rings, then for each its number of points and their coordinates.
 */
export type PackedGeometry = Float64Array<ArrayBuffer>;

const isPolygon = (geometry: Geometry): geometry is Polygon =>
	typeof (geometry as MultiPolygon)[0]?.[0]?.[0] === "number";

export const packGeometry = (input: Geometry): PackedGeometry => {
	if (!Array.isArray(input)) throw new ClippingError(INVALID_INPUT);
	const geometry = isPolygon(input) ? [input] : input;
	let length = 1;
	for (const polygon of geometry) {
		if (!Array.isArray(polygon)) throw new ClippingError(INVALID_INPUT);
		length++;
		for (const ring of polygon) {
			if (!Array.isArray(ring)) throw new ClippingError(INVALID_INPUT);
			length += 1 + ring.length * 2;
		}
	}
	const packed = new Float64Array(length);
	let cursor = 0;
	packed[cursor++] = geometry.length;
	for (const polygon of geometry) {
		packed[cursor++] = polygon.length;
		for (const ring of polygon) {
			packed[cursor++] = ring.length;
			for (const point of ring) {
				const x = point[0];
				const y = point[1];
				if (typeof x !== "number" || typeof y !== "number")
					throw new ClippingError(INVALID_INPUT);
				packed[cursor++] = x;
				packed[cursor++] = y;
			}
		}
	}
	return packed;
};

export const unpackGeometry = (packed: Float64Array): MultiPolygon => {
	let cursor = 0;
	const geometry = new Array<Polygon>(packed[cursor++]!);
	for (let p = 0; p < geometry.length; p++) {
		const polygon = new Array<Ring>(packed[cursor++]!);
		for (let r = 0; r < polygon.length; r++) {
			const ring = new Array<Pair>(packed[cursor++]!);
			for (let i = 0; i < ring.length; i++)
				ring[i] = [packed[cursor++]!, packed[cursor++]!];
			polygon[r] = ring;
		}
		geometry[p] = polygon;
	}
	return geometry;
};

/**
 * Clip packed geometries. The result is a view of the kernel's memory, good
 * only until the next clip.
 */
const clipInPlace = (
	operation: ClippingOperation,
	geometries: readonly Float64Array[],
): Float64Array => {
	kernel ??= loadKernel();
	const { memory, __stack_pointer: stack } = kernel;
	const stackTop = stack.value;
	let length = 0;
	for (const geometry of geometries) length += geometry.length;
	try {
		const input = kernel.reserveInput(length);
		const target = new Float64Array(memory.buffer, input, length);
		let cursor = 0;
		for (const geometry of geometries) {
			target.set(geometry, cursor);
			cursor += geometry.length;
		}
		const output = kernel.clip(
			OPERATIONS[operation],
			input,
			geometries.length,
			length >> 1,
		);
		return new Float64Array(memory.buffer, output, kernel.outputLength());
	} catch (error) {
		// A failure unwinds the kernel wherever it stood.
		stack.value = stackTop;
		throw error;
	}
};

export const clipPacked = (
	operation: ClippingOperation,
	...geometries: Float64Array[]
): PackedGeometry => clipInPlace(operation, geometries).slice();

const clipGeometries =
	(operation: ClippingOperation) =>
	(first: Geometry, ...others: Geometry[]): MultiPolygon =>
		unpackGeometry(
			clipInPlace(operation, [first, ...others].map(packGeometry)),
		);

export const union = clipGeometries("union");
export const intersection = clipGeometries("intersection");
export const xor = clipGeometries("xor");
export const difference = clipGeometries("difference");
