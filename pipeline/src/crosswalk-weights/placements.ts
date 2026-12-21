import { sha256 } from "@uk-data-atlas/artifacts";
import { createAreaGeometryCache } from "@uk-data-atlas/geometry";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { placeInRelease, releasesWithGeometry } from "./placement.ts";
import {
	placeByPostcodeLookup,
	postcodeLookupInput,
	postcodeLookupInputs,
} from "./postcodeLookupPlacement.ts";
import type { WeightAtoms } from "./atoms.ts";
import type { Placement } from "./weigh.ts";
import { readJsonSync } from "../lib/json.ts";

/**
 * Placements of the atoms in releases, kept as files (an Int32 index into the
 * release's codes for each atom, and the codes) so a release is placed again
 * only when its geometry or the atoms change. They are intermediates.
 */

/** A hash of where the atoms are, which every placement is keyed by. */
export const atomsKey = (
	atoms: Pick<WeightAtoms, "longitude" | "latitude">,
) => {
	const hash = createHash("sha256");
	for (const values of [atoms.longitude, atoms.latitude])
		hash.update(
			new Uint8Array(values.buffer, values.byteOffset, values.byteLength),
		);
	return hash.digest("hex");
};

const fileOf = (
	directory: string,
	geography: string,
	boundaryRelease: string,
) => join(directory, `${geography}__${boundaryRelease}.i32`);

/**
 * The input each release's placement is keyed by: its geometry, or for a
 * release placed by postcode lookup, that lookup (see
 * postcodeLookupPlacement.ts), even when the release has a names-only
 * geometry source. Undefined for a release with neither, or whose lookup is
 * not fetched.
 */
export const placementInputs = (
	root: string,
	geometryInput: (
		geography: string,
		boundaryRelease: string,
	) => string | undefined = releasesWithGeometry(root),
) => {
	const lookupInput = postcodeLookupInputs(root);
	return (geography: string, boundaryRelease: string) =>
		postcodeLookupInput(geography, boundaryRelease) === undefined
			? geometryInput(geography, boundaryRelease)
			: lookupInput(geography, boundaryRelease);
};

/** Raise when the placement rules change, so kept placements are made again. */
const PLACEMENT_VERSION = 2;

export const placementKey = (key: string, geometryInput: string) =>
	sha256(`${PLACEMENT_VERSION}\n${key}\n${geometryInput}`);

/** The placement a directory holds for a release, if it is of these atoms and this geometry. */
export const readPlacement = (
	directories: readonly string[],
	geography: string,
	boundaryRelease: string,
	expected?: { atomsKey: string; geometryInput: string },
): Placement | undefined => {
	for (const directory of directories) {
		const file = fileOf(directory, geography, boundaryRelease);
		if (!existsSync(`${file}.json`) || !existsSync(file)) continue;
		const meta = readJsonSync(`${file}.json`) as {
			key: string;
			codes: string[];
		};
		if (
			expected &&
			meta.key !== placementKey(expected.atomsKey, expected.geometryInput)
		)
			continue;
		const bytes = readFileSync(file);
		return {
			codes: meta.codes,
			area: new Int32Array(
				bytes.buffer.slice(
					bytes.byteOffset,
					bytes.byteOffset + bytes.byteLength,
				),
			),
		};
	}
	return undefined;
};

/**
 * Place the atoms in each release, one at a time, unless a directory already
 * holds a current placement. New placements go in `directories[0]`.
 */
export const ensurePlacements = async (
	root: string,
	atoms: Pick<WeightAtoms, "longitude" | "latitude" | "count" | "postcodes">,
	releases: ReadonlyArray<{ geography: string; boundaryRelease: string }>,
	directories: readonly string[],
	{
		rebuild = false,
		reuseDirectories = directories,
		onPlaced,
	}: {
		rebuild?: boolean;
		reuseDirectories?: readonly string[];
		onPlaced?: (
			release: { geography: string; boundaryRelease: string },
			seconds: number | undefined,
		) => void;
	} = {},
) => {
	const key = atomsKey(atoms);
	const inputOf = placementInputs(root);
	const longitudes = new Float64Array(
		new SharedArrayBuffer(atoms.longitude.byteLength),
	);
	longitudes.set(atoms.longitude);
	const latitudes = new Float64Array(
		new SharedArrayBuffer(atoms.latitude.byteLength),
	);
	latitudes.set(atoms.latitude);
	mkdirSync(directories[0]!, { recursive: true });
	let geometryValidated = false;
	const placeRelease = async (release: (typeof releases)[number]) => {
		const byLookup =
			postcodeLookupInput(release.geography, release.boundaryRelease) !==
			undefined;
		const input = inputOf(release.geography, release.boundaryRelease);
		if (input === undefined)
			throw new Error(
				`No geometry or postcode lookup for ${release.geography}/${release.boundaryRelease}`,
			);
		const expected = { atomsKey: key, geometryInput: input };
		if (
			!rebuild &&
			readPlacement(
				reuseDirectories,
				release.geography,
				release.boundaryRelease,
				expected,
			)
		) {
			return undefined;
		}
		if (!byLookup && !geometryValidated) {
			// Validate all compiled releases once. Each worker opens only the one it places.
			createAreaGeometryCache(root, 1);
			geometryValidated = true;
		}
		const result = byLookup
			? await placeByPostcodeLookup(
					root,
					release.geography,
					release.boundaryRelease,
					atoms,
				)
			: await placeInRelease({
					root,
					geography: release.geography,
					boundaryRelease: release.boundaryRelease,
					longitudes: longitudes.buffer as SharedArrayBuffer,
					latitudes: latitudes.buffer as SharedArrayBuffer,
				});
		const file = fileOf(
			directories[0]!,
			release.geography,
			release.boundaryRelease,
		);
		writeFileSync(
			file,
			new Uint8Array(
				result.area.buffer,
				result.area.byteOffset,
				result.area.byteLength,
			),
		);
		writeFileSync(
			`${file}.json`,
			JSON.stringify({
				key: placementKey(key, input),
				atomsKey: key,
				codes: result.codes,
			}),
		);
		return result.seconds;
	};
	const concurrency = process.env.ATLAS_WEIGHT_ATOM_JOBS === "2" ? 2 : 1;
	for (let start = 0; start < releases.length; start += concurrency) {
		const batch = releases.slice(start, start + concurrency);
		const placed = await Promise.allSettled(batch.map(placeRelease));
		for (const [index, result] of placed.entries()) {
			if (result.status === "rejected") throw result.reason;
			onPlaced?.(batch[index]!, result.value);
		}
	}
};

export const placementFilesOutside = (
	names: readonly string[],
	keep: ReadonlySet<string>,
	directory: string,
) =>
	names
		.map((name) => join(directory, name))
		.filter((path) => !keep.has(path));

export const placementFile = fileOf;
