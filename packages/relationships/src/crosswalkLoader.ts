import {
	readSqliteCrosswalkInventory,
	readSqliteCrosswalk,
	SqliteCrosswalkEdges,
} from "./atlasCrosswalks.ts";
import { requireAtlasPayload } from "@uk-data-atlas/atlas-db";
import type { CrosswalkArtifact } from "./crosswalkTypes.ts";
import type { CrosswalkInventory } from "./crosswalkInventory.ts";
import type { RelationshipPathInventory } from "./relationshipPaths.ts";
import type {
	CrosswalkEdges,
	CrosswalkHeader,
	CrosswalkLookup,
} from "./translation.ts";
import { atlasDatabasePath } from "@uk-data-atlas/atlas-db";

export const readCrosswalkInventory = readSqliteCrosswalkInventory;

export const DEFAULT_CROSSWALK_CACHE_BYTES = 64 * 1024 * 1024;

class LazyCrosswalkLookup implements CrosswalkLookup {
	private readonly entries: CrosswalkInventory["crosswalks"];
	private readonly loaded = new Map<
		string,
		{ artifact: CrosswalkArtifact; bytes: number }
	>();
	private bytes = 0;
	readonly edges: CrosswalkEdges;

	private readonly repositoryRoot: string;
	private readonly maxBytes: number;
	private readonly databasePath?: string;
	constructor(
		repositoryRoot: string,
		inventory: CrosswalkInventory,
		maxBytes: number,
		databasePath?: string,
	) {
		this.repositoryRoot = repositoryRoot;
		this.maxBytes = maxBytes;
		this.databasePath = databasePath;

		if (!Number.isSafeInteger(maxBytes) || maxBytes < 0)
			throw new Error(
				"Crosswalk cache bytes must be a non-negative safe integer.",
			);
		this.entries = inventory.crosswalks;
		const edges = new SqliteCrosswalkEdges(
			repositoryRoot,
			inventory,
			databasePath,
		);
		this.edges = {
			describe: (predicate) => this.entries.filter(predicate),
			of: (id, side, code) => edges.of(id, side, code),
			codes: (id, side) => edges.codes(id, side),
		};
	}

	get(id: string): CrosswalkArtifact | undefined {
		const cached = this.loaded.get(id);
		if (cached) {
			this.loaded.delete(id);
			this.loaded.set(id, cached);
			return cached.artifact;
		}
		const expected = this.entries.find((crosswalk) => crosswalk.id === id);
		if (!expected) return undefined;
		const { artifact, bytes } = readSqliteCrosswalk(
			this.repositoryRoot,
			expected,
			this.databasePath,
			(size) => this.makeRoom(size),
		);
		if (bytes <= this.maxBytes) {
			this.loaded.set(id, { artifact, bytes });
			this.bytes += bytes;
		}
		return artifact;
	}

	/**
	 * Drops the least recently used crosswalks before another is read, so the
	 * old and the new are not in memory together.
	 */
	private makeRoom(bytes: number) {
		if (bytes > this.maxBytes) return;
		while (this.bytes + bytes > this.maxBytes) {
			const oldest = this.loaded.keys().next().value!;
			this.bytes -= this.loaded.get(oldest)!.bytes;
			this.loaded.delete(oldest);
		}
	}

	stats() {
		return {
			entries: this.loaded.size,
			bytes: this.bytes,
			maxBytes: this.maxBytes,
		};
	}

	*values(): Iterable<CrosswalkArtifact> {
		for (const crosswalk of this.entries) yield this.get(crosswalk.id)!;
	}

	where(
		predicate: (header: CrosswalkHeader) => boolean,
	): CrosswalkArtifact[] {
		return this.entries
			.filter(predicate)
			.map((crosswalk) => this.get(crosswalk.id)!);
	}
}

export const readCrosswalkLookup = (
	repositoryRoot: string,
	inventory: CrosswalkInventory,
	maxBytes = DEFAULT_CROSSWALK_CACHE_BYTES,
	databasePath?: string,
): CrosswalkLookup =>
	new LazyCrosswalkLookup(repositoryRoot, inventory, maxBytes, databasePath);

/**
 * Points equal strings at one copy. The paths name a few thousand crosswalks
 * and releases hundreds of thousands of times, and parsing makes a string of
 * each.
 */
const shareStrings = (value: object, known = new Map<string, string>()) => {
	const fields = value as Record<string, unknown>;
	for (const key in fields) {
		const field = fields[key];
		if (typeof field === "string") {
			const shared = known.get(field);
			if (shared === undefined) known.set(field, field);
			else fields[key] = shared;
		} else if (typeof field === "object" && field !== null)
			shareStrings(field, known);
	}
};

export const readRelationshipPathInventory = (
	repositoryRoot: string,
	crosswalks: CrosswalkInventory,
): RelationshipPathInventory => {
	const path = atlasDatabasePath(repositoryRoot);
	const inventory = JSON.parse(
		requireAtlasPayload(repositoryRoot, "relationship-paths"),
	) as RelationshipPathInventory;
	if (
		inventory.schemaVersion !== 1 ||
		!Array.isArray(inventory.paths) ||
		inventory.crosswalkInventoryHash !== crosswalks.contentHash
	) {
		throw new Error(`Invalid relationship path inventory at ${path}`);
	}
	shareStrings(inventory.paths);
	return inventory;
};
