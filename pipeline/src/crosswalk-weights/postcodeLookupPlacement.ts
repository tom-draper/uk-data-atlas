import { createReadStream, existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { csvFields } from "@uk-data-atlas/artifacts";
import { sourceDir } from "@uk-data-atlas/datasets";
import { NONE, releaseKey } from "@uk-data-atlas/geography";
import { compareCodeUnits } from "@uk-data-atlas/atlas-db/search";
import {
	isAtomRow,
	onspdEdition,
	readPostcodeRows,
	type PostcodeRow,
} from "./atoms.ts";
import type { Placement } from "./weigh.ts";
import { readJsonSync } from "../lib/json.ts";

/**
 * Releases with no boundaries whose atoms are placed by an official postcode
 * lookup instead: each postcode atom is in the area the lookup gives its
 * postcode, and an atom whose postcode the lookup does not hold (one created
 * since, or an output area without a postcode) is in none.
 *
 * County electoral divisions of May 2017: ONS published names and codes but no
 * boundaries. The February 2018 ONS Postcode Directory, the first edition with
 * a county electoral division column, gives each postcode's division by its
 * grid reference, before any division was redrawn for May 2021.
 */
export const POSTCODE_LOOKUP_PLACEMENTS: Readonly<
	Record<string, { directory: string; file: string }>
> = {
	[releaseKey("countyElectoralDivision", "2017-05-en-names")]: {
		directory: sourceDir(
			"lookups",
			"postcode-to-county-electoral-division/2017-05-en",
		),
		file: "postcode-county-electoral-division.csv.gz",
	},
};

/** The lookup that places atoms in a release, relative to data/source, if any. */
export const postcodeLookupInput = (
	geography: string,
	boundaryRelease: string,
) => {
	const source =
		POSTCODE_LOOKUP_PLACEMENTS[releaseKey(geography, boundaryRelease)];
	return source && `${source.directory}/${source.file}`;
};

/**
 * The input a release placed by postcode lookup is keyed by: the lookup's
 * hash as its metadata records it, or undefined for a release placed by
 * geometry or a lookup not yet fetched.
 */
export const postcodeLookupInputs = (root: string) => {
	const inputs = new Map<string, string>();
	for (const [key, { directory, file }] of Object.entries(
		POSTCODE_LOOKUP_PLACEMENTS,
	)) {
		const meta = join(root, "data/source", directory, "meta.json");
		if (!existsSync(meta)) continue;
		const sha256 = (
			readJsonSync(meta) as {
				files: Array<{ path: string; sha256: string }>;
			}
		).files.find((entry) => entry.path === file)?.sha256;
		if (sha256) inputs.set(key, `postcode-lookup:${sha256}`);
	}
	return (geography: string, boundaryRelease: string) =>
		inputs.get(releaseKey(geography, boundaryRelease));
};

/** Read a lookup of `pcds` to an area code. */
export const readPostcodeLookup = async (path: string) => {
	const lookup = new Map<string, string>();
	let header: string[] | undefined;
	for await (const line of createInterface({
		input: createReadStream(path).pipe(createGunzip()),
		crlfDelay: Infinity,
	})) {
		if (line === "") continue;
		const fields = csvFields(line);
		if (!header) {
			header = fields;
			if (header.length !== 2 || header[0] !== "pcds")
				throw new Error(`${path}: expected pcds and one code column`);
			continue;
		}
		lookup.set(fields[0]!, fields[1]!);
	}
	return lookup;
};

/**
 * Place atoms by the postcode each was made from, in the order the atoms were
 * made (see `buildWeightAtoms`): the rows that pass `isAtomRow`, then output
 * areas without a postcode, which the lookup cannot place.
 */
export const placeByPostcode = async (
	rows: AsyncIterable<PostcodeRow> | Iterable<PostcodeRow>,
	lookup: ReadonlyMap<string, string>,
	atomCount: number,
	postcodeCount: number,
): Promise<Placement> => {
	const codes = [...new Set(lookup.values())].sort(compareCodeUnits);
	const index = new Map(codes.map((code, at) => [code, at]));
	const area = new Int32Array(atomCount).fill(NONE);
	let at = 0;
	let placed = 0;
	for await (const row of rows) {
		if (!isAtomRow(row)) continue;
		if (at === postcodeCount)
			throw new Error("More postcode rows than postcode atoms");
		const code = lookup.get(row.postcode);
		if (code !== undefined) {
			area[at] = index.get(code)!;
			placed += 1;
		}
		at += 1;
	}
	if (at !== postcodeCount)
		throw new Error(
			`${at} postcode rows for ${postcodeCount} postcode atoms`,
		);
	if (placed === 0) throw new Error("The lookup placed no postcode atom");
	return { codes, area };
};

/** Place the atoms in a release that has a postcode lookup placement. */
export const placeByPostcodeLookup = async (
	root: string,
	geography: string,
	boundaryRelease: string,
	atoms: { count: number; postcodes: number },
) => {
	const started = performance.now();
	const source =
		POSTCODE_LOOKUP_PLACEMENTS[releaseKey(geography, boundaryRelease)];
	if (!source)
		throw new Error(
			`No postcode lookup for ${geography}/${boundaryRelease}`,
		);
	const placement = await placeByPostcode(
		readPostcodeRows(onspdEdition(root)),
		await readPostcodeLookup(
			join(root, "data/source", source.directory, source.file),
		),
		atoms.count,
		atoms.postcodes,
	);
	return { ...placement, seconds: (performance.now() - started) / 1000 };
};
