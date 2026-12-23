/**
 * The compiled datasets' manifest, and beside it what compiled each one.
 *
 * The manifest says what the datasets are, and the database stores it. A
 * fingerprint says which source files compiled one, so it changes with edits
 * that leave the data as it was. Kept in its own file, it lets the stages that
 * read the manifest be skipped after such an edit.
 */
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { out } from "./output.ts";

const MANIFEST = "dataset-manifest";
const FINGERPRINTS = "dataset-fingerprints";

/** What compiled a dataset, and the hash of the output it is true of. */
type RecordedFingerprint = { fingerprint?: string; sha256: string };

type Fingerprinted = {
	type: string;
	fingerprint?: string;
	compiled: { sha256: string };
};

/** Each dataset's recorded fingerprint by type; none if the file is missing. */
export const readDatasetFingerprints = (
	directory: string,
): Record<string, RecordedFingerprint> => {
	try {
		return JSON.parse(
			readFileSync(join(directory, `${FINGERPRINTS}.json`), "utf8"),
		).datasets;
	} catch {
		return {};
	}
};

/** The fingerprint recorded for exactly this output of the dataset. */
export const recordedFingerprint = (
	recorded: Readonly<Record<string, RecordedFingerprint>>,
	{ type, compiled }: Pick<Fingerprinted, "type" | "compiled">,
) =>
	recorded[type]?.sha256 === compiled.sha256
		? recorded[type].fingerprint
		: undefined;

/**
 * Gives manifest entries read from `directory` the fingerprints recorded
 * there. The website's manifest keeps its own, which are left as they are.
 */
export const withFingerprints = <Entry extends Fingerprinted>(
	entries: readonly Entry[],
	directory: string,
): Entry[] => {
	const recorded = readDatasetFingerprints(directory);
	return entries.map((entry) => ({
		...entry,
		fingerprint: entry.fingerprint ?? recordedFingerprint(recorded, entry),
	}));
};

/** Writes the manifest, and its fingerprints apart from it. */
export const writeDatasetManifest = async (
	entries: readonly Fingerprinted[],
	directory: string,
) => {
	// An interrupted write leaves no fingerprints, so nothing is reused,
	// rather than the last run's beside this one's manifest.
	await rm(join(directory, `${FINGERPRINTS}.json`), { force: true });
	await out(
		MANIFEST,
		{
			version: 1,
			datasets: entries.map(({ fingerprint: _, ...entry }) => entry),
		},
		directory,
	);
	await out(
		FINGERPRINTS,
		{
			version: 1,
			datasets: Object.fromEntries(
				entries.map(({ type, fingerprint, compiled }) => [
					type,
					{ fingerprint, sha256: compiled.sha256 },
				]),
			),
		},
		directory,
	);
};
