import type { AreaInventory, AreaRecord } from "./areaInventory.ts";
import { atlasDatabasePath } from "@uk-data-atlas/atlas-db";
import {
	openBuildMetadata,
	openReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";

export const readSqliteAreaInventory = (
	repositoryRoot: string,
	databasePath = atlasDatabasePath(repositoryRoot),
): AreaInventory => {
	const database = openReadOnlyDatabase(databasePath);
	try {
		const build = openBuildMetadata(databasePath);
		let header;
		let built: Map<string, Record<string, unknown>>;
		try {
			header = build
				.prepare(
					"SELECT schema_version AS schemaVersion, content_hash AS contentHash, boundary_registry_hash AS boundaryRegistryHash FROM area_inventory_metadata",
				)
				.get();
			built = new Map(
				build
					.prepare(
						"SELECT geography, release, record_count AS recordCount, artifact, content_hash AS contentHash, code_property AS codeProperty, name_property AS nameProperty, derived_from AS derivedFrom FROM area_release_build",
					)
					.all()
					.map((row) => [`${row.geography}/${row.release}`, row]),
			);
		} finally {
			build.release();
		}
		if (!header || header.schemaVersion !== 1)
			throw new Error("Invalid SQLite area inventory");
		const releases = database
			.prepare(
				"SELECT release, geography, status, reason FROM area_release ORDER BY inventory_position",
			)
			.all()
			.map((row) => {
				const identity = {
					id: row.release as string,
					geography: row.geography as string,
				};
				if (row.status !== "available")
					return {
						...identity,
						status: "not-compiled" as const,
						reason: row.reason as string,
					};
				const artifact = built.get(
					`${identity.geography}/${identity.id}`,
				);
				if (!artifact)
					throw new Error(
						`Missing area release build row ${identity.geography}/${identity.id}`,
					);
				return {
					...identity,
					status: "available" as const,
					recordCount: artifact.recordCount as number,
					artifact: artifact.artifact as string,
					contentHash: artifact.contentHash as string,
					codeProperty: artifact.codeProperty as string,
					nameProperty: artifact.nameProperty as string,
					...(artifact.derivedFrom === null
						? {}
						: {
								derivedFrom: JSON.parse(
									artifact.derivedFrom as string,
								),
							}),
				};
			});
		return {
			schemaVersion: 1,
			contentHash: header.contentHash as string,
			boundaryRegistryHash: header.boundaryRegistryHash as string,
			releases,
		};
	} finally {
		database.release();
	}
};

type AvailableAreaRelease = Extract<
	AreaInventory["releases"][number],
	{ status: "available" }
>;

const readInventoryRows = (
	databasePath: string,
	release: AvailableAreaRelease,
	columns: "a.code" | "a.code, v.name, v.aliases",
) => {
	const database = openReadOnlyDatabase(databasePath);
	try {
		const header = database
			.prepare(
				"SELECT id FROM area_release WHERE geography = ? AND release = ?",
			)
			.get(release.geography, release.id);
		const build = openBuildMetadata(databasePath);
		let hash;
		try {
			hash = build
				.prepare(
					"SELECT content_hash FROM area_release_build WHERE geography = ? AND release = ?",
				)
				.get(release.geography, release.id)?.content_hash;
		} finally {
			build.release();
		}
		if (!header || hash !== release.contentHash)
			throw new Error(
				`Invalid area release ${release.geography}/${release.id}`,
			);
		const rows = database
			.prepare(
				`SELECT ${columns} FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.release_id = ? AND v.in_inventory = 1 ORDER BY v.inventory_position`,
			)
			.all(header.id);
		if (rows.length !== release.recordCount)
			throw new Error(
				`Invalid area release ${release.geography}/${release.id}`,
			);
		return rows;
	} finally {
		database.release();
	}
};

const areaRecord = (row: Record<string, unknown>): AreaRecord => ({
	code: row.code as string,
	name: row.name as string,
	...(row.aliases === null
		? {}
		: { aliases: JSON.parse(row.aliases as string) }),
});

export const readSqliteAreas = (
	repositoryRoot: string,
	release: AvailableAreaRelease,
	databasePath = atlasDatabasePath(repositoryRoot),
): AreaRecord[] =>
	readInventoryRows(databasePath, release, "a.code, v.name, v.aliases").map(
		areaRecord,
	);

/**
 * Reads one code's record in every release holding it, by the code's index.
 * Each release found is checked against the inventory as a whole one is, once
 * for each database file read.
 */
export const sqliteAreaRecordsOf = (
	repositoryRoot: string,
	inventory: AreaInventory,
	databasePath = atlasDatabasePath(repositoryRoot),
) => {
	const hashes = new Map<string, string>(
		inventory.releases.flatMap((release) =>
			release.status === "available"
				? [
						[
							`${release.geography}/${release.id}`,
							release.contentHash,
						] as const,
					]
				: [],
		),
	);
	const checked = new Set<string>();
	let generation: number | undefined;
	const check = (key: string, geography: string, release: string) => {
		const build = openBuildMetadata(databasePath);
		try {
			const row = build
				.prepare(
					"SELECT content_hash FROM area_release_build WHERE geography = ? AND release = ?",
				)
				.get(geography, release);
			if (row?.content_hash !== hashes.get(key))
				throw new Error(`Invalid area release ${key}`);
		} finally {
			build.release();
		}
		checked.add(key);
	};
	return (code: string): Map<string, AreaRecord> => {
		const database = openReadOnlyDatabase(databasePath);
		try {
			if (generation !== database.generation) {
				checked.clear();
				generation = database.generation;
			}
			const found = new Map<string, AreaRecord>();
			for (const row of database
				.prepare(
					"SELECT r.geography, r.release, a.code, v.name, v.aliases FROM area a JOIN area_version v ON v.area_id = a.id JOIN area_release r ON r.id = v.release_id WHERE a.code = ? AND v.in_inventory = 1 ORDER BY r.inventory_position",
				)
				.all(code)) {
				const key = `${row.geography}/${row.release}`;
				if (!hashes.has(key)) continue;
				if (!checked.has(key))
					check(key, row.geography as string, row.release as string);
				found.set(key, areaRecord(row));
			}
			return found;
		} finally {
			database.release();
		}
	};
};

export const readSqliteAreaCodes = (
	repositoryRoot: string,
	release: AvailableAreaRelease,
	databasePath = atlasDatabasePath(repositoryRoot),
): Set<string> =>
	new Set(
		readInventoryRows(databasePath, release, "a.code").map(
			(row) => row.code as string,
		),
	);
