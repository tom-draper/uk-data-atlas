import { checkSchemaConventions } from "../storage/schemaConventions.ts";
import { writeAreaHierarchy } from "../storage/areaHierarchy.ts";
import { writePlaceLocations } from "../storage/placeLocations.ts";
import { writeAreaLocations } from "../storage/areaLocations.ts";
import { buildProvenance } from "./buildProvenance.ts";
import {
	postcodeLookupsOf,
	weightInputPaths,
} from "../storage/crosswalkInputSources.ts";
import { statisticsReadPathTables } from "../storage/statisticsReadPathTables.ts";
import { writeSqliteTables } from "@uk-data-atlas/artifacts";
import type { StatisticsReadPath } from "@uk-data-atlas/measures";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	artifactDirectory,
	buildMetadataPathOf,
	buildLog,
	closeReadOnlyDatabase,
	formatCount,
	packText,
	readBuildPayload,
} from "@uk-data-atlas/atlas-db";
import {
	legalDateRates,
	publishPreparedDatabase,
	publishVacuumed,
	writeAreaChangeEvents,
	writeAreaChangeExtent,
	dropDefaultObservation,
	writeDefaultObservation,
	writePostcodeAreas,
	writeSchemaDocs,
	writeSeriesAttribution,
	writeCrosswalkChains,
	writeAreaPeriodChange,
	writeCountRates,
	writeSeriesCoverage,
	writeSearchTable,
} from "../storage/index.ts";
import { readLegalDates } from "../storage/legalDates.ts";
import { crosswalkSetHash } from "../crosswalk-weights/crosswalkSetHash.ts";
import { crosswalkWeightsPath } from "../crosswalk-weights/paths.ts";
import { convertedSeriesPath } from "../conversion/paths.ts";
import { writeScaledWards } from "../conversion/scaledWards.ts";
import { copyConvertedSeries } from "../conversion/storeConverted.ts";
import { copyNotionalSeries } from "../notional/copyNotional.ts";
import { copyLocalNotionalSeries } from "../notional/local/copyLocalNotional.ts";
import { copyNotionalMetrics } from "../notional/notionalMetrics.ts";
import { copyWardEstimates } from "../notional/copyWardEstimates.ts";
import { copyWardVotes } from "../notional/copyWardVotes.ts";
import { notionalPath } from "../notional/store.ts";
import type { PostcodeAreasArtifact } from "@uk-data-atlas/geography";
import {
	postcodeAreasDirectory,
	readPostcodeAreaComponent,
	readPostcodeAreaDistanceFallbacks,
} from "../postcodes/storePostcodeAreas.ts";
import { loadIdRegistries } from "../ids/idRegistries.ts";
import { buildArtifactPath, geographyCatalogues } from "@uk-data-atlas/areas";
import { readJsonSync } from "../lib/json.ts";

/**
 * `crosswalkWeights: false` leaves crosswalks with only their own weights, for
 * fixtures whose roots hold no census counts and place no real releases. The
 * converted series and the notional estimates are built through those
 * weights, so they go with them.
 * `documentSchema: false` skips the search table and the schema docs, which
 * describe the full build's tables and fail on a fixture's partial ones.
 * `areaLocations: false` skips geometry for fixtures with no geometry store.
 * `placeProducts: false` skips hierarchy and named-place products in partial fixtures.
 */
export function assembleAtlas(
	root: string,
	{
		crosswalkWeights = true,
		convertedSeries = crosswalkWeights,
		notionalElections = crosswalkWeights,
		documentSchema = crosswalkWeights,
		areaLocations = crosswalkWeights,
		placeProducts = crosswalkWeights,
	}: {
		crosswalkWeights?: boolean;
		convertedSeries?: boolean;
		notionalElections?: boolean;
		documentSchema?: boolean;
		areaLocations?: boolean;
		placeProducts?: boolean;
	} = {},
) {
	const directory = join(root, "data/build");
	const path = join(directory, "atlas.sqlite");
	const components = [
		join(directory, "atlas-base.sqlite"),
		join(directory, "postcode-index.sqlite"),
	] as const;
	for (const component of components)
		if (!existsSync(component))
			throw new Error(`Missing atlas component ${component}`);
	// The geography catalogues are stored as the exact bytes their stages
	// wrote, read here rather than from a copy collected beforehand.
	const payloads = geographyCatalogues.map((id) => ({
		id,
		payload: readFileSync(buildArtifactPath(root, `${id}.json`), "utf8"),
	}));
	const postcodeAreas = readJsonSync(
		join(postcodeAreasDirectory(root), "manifest.json"),
	) as PostcodeAreasArtifact;
	// The areas that only a postcode lookup names take ids here, so these
	// registries are the ones the base database was built with.
	const ids = loadIdRegistries(root);
	const temporary = `${path}.${randomUUID()}.tmp`;
	// The build metadata is assembled beside the database the same way: the
	// base stage's file is copied, and this stage adds its own documents.
	const buildPath = buildMetadataPathOf(path);
	const buildTemporary = `${buildPath}.${randomUUID()}.tmp`;
	try {
		copyFileSync(components[0], temporary);
		copyFileSync(buildMetadataPathOf(components[0]), buildTemporary);
		const database = new DatabaseSync(temporary);
		const build = new DatabaseSync(buildTemporary);
		try {
			build.exec(
				"PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; BEGIN",
			);
			database
				.prepare("ATTACH DATABASE ? AS postcode_component")
				.run(components[1]);
			if (crosswalkWeights)
				database
					.prepare("ATTACH DATABASE ? AS weights_component")
					.run(crosswalkWeightsPath(root));
			if (convertedSeries)
				database
					.prepare("ATTACH DATABASE ? AS converted_component")
					.run(convertedSeriesPath(root));
			if (notionalElections && !existsSync(notionalPath(root)))
				throw new Error(
					`Missing atlas component ${notionalPath(root)}`,
				);
			if (notionalElections)
				database
					.prepare("ATTACH DATABASE ? AS notional_component")
					.run(notionalPath(root));
			// The private database has no cascading foreign keys. Check all
			// references before publishing instead of probing them on every insert.
			database.exec(
				"PRAGMA cache_size = -65536; PRAGMA mmap_size = 2147483648; PRAGMA foreign_keys = OFF; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; BEGIN",
			);
			const insertStored = build.prepare(
				"INSERT OR REPLACE INTO payload (id, payload) VALUES (?, ?)",
			);
			const insertPayload = (id: string, text: string) =>
				insertStored.run(id, packText(text));
			for (const { id, payload } of payloads) insertPayload(id, payload);
			writeSqliteTables(
				build,
				statisticsReadPathTables(
					readJsonSync(
						join(directory, "statistics-read-path.json"),
					) as StatisticsReadPath,
				),
			);
			const postcode = readBuildPayload(components[1], "postcode-index");
			if (postcode === undefined)
				throw new Error("Missing postcode index payload");
			insertPayload("postcode-index", postcode);
			writePostcodeAreas(
				database,
				build,
				postcodeAreas,
				(name) => readPostcodeAreaComponent(root, name),
				ids,
				readPostcodeAreaDistanceFallbacks(root, postcodeAreas),
			);
			insertPayload("postcode-areas", JSON.stringify(postcodeAreas));
			if (crosswalkWeights) {
				const component = database
					.prepare(
						"SELECT value FROM weights_component.meta WHERE key = 'crosswalk_inventory_hash'",
					)
					.get();
				if (component?.value !== crosswalkSetHash(database, build))
					throw new Error(
						"The crosswalk weights were computed for other crosswalks: rebuild crosswalk-weights",
					);
				// The crosswalks' own weights stay; these are the bases beside them.
				database.exec(
					"INSERT INTO main.crosswalk_weight SELECT * FROM weights_component.crosswalk_weight",
				);
				// Atom inputs contribute to each added basis; do not attribute them
				// to exact or single-target weights implied by the view.
				database.exec(`CREATE TABLE crosswalk_weight_input (
					crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id),
					basis_id TEXT NOT NULL REFERENCES weight_basis(id),
					input TEXT NOT NULL REFERENCES crosswalk_input_source(input),
					PRIMARY KEY (crosswalk_id, basis_id, input)
				) WITHOUT ROWID, STRICT`);
				database.exec(`CREATE TABLE crosswalk_weight_boundary_source (
					crosswalk_id INTEGER NOT NULL REFERENCES crosswalk(id),
					basis_id TEXT NOT NULL REFERENCES weight_basis(id),
					side TEXT NOT NULL CHECK (side IN ('from', 'to')),
					source_id INTEGER NOT NULL REFERENCES source(id),
					PRIMARY KEY (crosswalk_id, basis_id, side)
				) WITHOUT ROWID, STRICT`);
				for (const [side, column] of [
					["from", "from_release_id"],
					["to", "to_release_id"],
				] as const)
					database
						.prepare(
							`INSERT INTO crosswalk_weight_boundary_source
						SELECT DISTINCT w.crosswalk_id, w.basis_id, ?, b.source_id
						FROM weights_component.crosswalk_weight w JOIN crosswalk c ON c.id = w.crosswalk_id
						JOIN boundary_release_source b ON b.release_id = c.${column}`,
						)
						.run(side);
				const expectedWeightSides =
					Number(
						database
							.prepare(
								"SELECT count(*) AS n FROM (SELECT DISTINCT crosswalk_id, basis_id FROM weights_component.crosswalk_weight)",
							)
							.get()!.n,
					) * 2;
				const recordedWeightSides = Number(
					database
						.prepare(
							"SELECT count(*) AS n FROM crosswalk_weight_boundary_source",
						)
						.get()!.n,
				);
				if (recordedWeightSides !== expectedWeightSides)
					throw new Error(
						"Missing boundary sources for crosswalk weights",
					);
				const addWeightInput = database.prepare(
					"INSERT INTO crosswalk_weight_input VALUES (?, ?, ?)",
				);
				const provenanceOf = database.prepare(
					"SELECT provenance FROM crosswalk WHERE id = ?",
				);
				for (const row of database
					.prepare(
						"SELECT DISTINCT crosswalk_id, basis_id FROM weights_component.crosswalk_weight",
					)
					.all()) {
					const provenance = provenanceOf.get(
						row.crosswalk_id as number,
					)?.provenance;
					for (const input of [
						...weightInputPaths(root),
						...postcodeLookupsOf(
							typeof provenance === "string"
								? JSON.parse(provenance)
								: null,
						),
					])
						addWeightInput.run(
							row.crosswalk_id as number,
							row.basis_id as string,
							input,
						);
				}
			}
			// Every converted series is marked as one, and none of its values
			// as observed, or the copy fails.
			if (convertedSeries) copyConvertedSeries(database, ids);
			// Every basis is in main now, and so are the error factors: each old
			// release gets one edge to the current one.
			// Routers read all bases from main once the component is copied.
			// Release the attachments that the rest of assembly no longer needs.
			database.exec("COMMIT; DETACH DATABASE postcode_component");
			if (crosswalkWeights)
				database.exec("DETACH DATABASE weights_component");
			if (convertedSeries)
				database.exec("DETACH DATABASE converted_component");
			database.exec("BEGIN");
			if (crosswalkWeights) writeCrosswalkChains(database, ids);
			// The population step of each pair of releases, which needs the
			// same weights, says how much each persisting area changed.
			if (crosswalkWeights) writeAreaChangeExtent(database);
			if (notionalElections) {
				copyNotionalSeries(database, ids);
				copyNotionalMetrics(database, ids);
				copyLocalNotionalSeries(database, ids);
				copyWardEstimates(database, ids);
				copyWardVotes(database, ids);
			}
			// Reads the converted small areas and the published ward counts,
			// and adds a model to the ones the elections made.
			if (convertedSeries) {
				const scaled = writeScaledWards(database, ids);
				buildLog.info(
					`Scaled ward populations: ${formatCount(scaled.values)} values in ${formatCount(scaled.series)} series`,
				);
			}
			// After every series is in: the default view ranks them. An atlas
			// built without statistics has no series to rank.
			if (
				database
					.prepare(
						"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'measure'",
					)
					.get()
			) {
				// Validate row uniqueness after rebuilding rates, on the view
				// that will be published.
				writeDefaultObservation(database, undefined, {
					checkUniqueRows: false,
				});
				// Reads the winning counts and population of the ranking, so
				// after it, and the ranking is written again to place the
				// rebuilt rates among the published and converted ones.
				const rateStart = performance.now();
				const rates = writeCountRates(database, ids);
				dropDefaultObservation(database);
				writeDefaultObservation(database, undefined, {
					checkUniqueRows: crosswalkWeights ? "canonical" : true,
				});
				for (const rate of rates)
					buildLog.info(
						`Rebuilt ${rate.rate}: ${formatCount(rate.values)} values in ${formatCount(rate.series)} series, ${formatCount(rate.earlier)} on an earlier year's denominator, ${formatCount(rate.unmatched)} counts with none`,
					);
				buildLog.info(
					`Rebuilt rates in ${((performance.now() - rateStart) / 1000).toFixed(1)}s`,
				);
				// Reads the ranking and every observation: what the release can
				// answer, before ANALYZE.
				writeSeriesCoverage(database);
				writeSeriesAttribution(database);
				// After the ranking and the boundary change extents: the change
				// in each measure on fixed boundaries, and how far a published
				// change is a boundary move.
				const changes = writeAreaPeriodChange(database);
				buildLog.info(
					`Area period changes: ${formatCount(changes.rows)} pairs, ${formatCount(changes.spans)} boundary spans, ${formatCount(changes.breaks)} method breaks`,
				);
			}
			// After the crosswalks and their weights, which the events read.
			// Dated by the ONS Code History Database where it has the change,
			// else by edition. A release built without that source keeps
			// edition dates throughout, and says so.
			const legalDates = readLegalDates(root);
			if (!legalDates)
				buildLog.warn(
					"No Code History Database source: area change events keep their edition dates.",
				);
			writeAreaChangeEvents(database, legalDates);
			for (const { geography, events, legal } of legalDateRates(database))
				buildLog.info(
					`Area change events ${geography}: ${formatCount(legal)} of ${formatCount(events)} have a legal date`,
				);
			if (placeProducts) {
				writeAreaHierarchy(database);
				writePlaceLocations(database);
			}
			if (areaLocations) writeAreaLocations(database, root);
			// Last, so the docs see every table and a missing description
			// fails the build.
			if (documentSchema) {
				writeSearchTable(database);
				writeSchemaDocs(database);
				const findings = checkSchemaConventions(database);
				if (findings.length > 0)
					throw new Error(
						`The atlas schema violates its conventions:\n${findings
							.map(({ rule, subject }) => `- ${rule}: ${subject}`)
							.join("\n")}`,
					);
			}
			database.exec("COMMIT");
			build.exec("COMMIT");
		} finally {
			build.close();
			database.close();
		}
		const hasMeta = new DatabaseSync(temporary, { readOnly: true });
		let provenance: Record<string, string> = {};
		try {
			if (
				hasMeta
					.prepare(
						"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'meta'",
					)
					.get()
			)
				provenance = buildProvenance(root, temporary, buildTemporary);
		} finally {
			hasMeta.close();
		}
		// Assembly already writes a private file beside the destination.
		// Publish it directly after collecting statistics and validating it.
		const publicationMmapBytes = 1024 ** 3;
		publishPreparedDatabase(temporary, path, {
			check: "integrity_check",
			checkMmapBytes: publicationMmapBytes,
			// Ship planner statistics for ad-hoc queries and bound mapped
			// pages while scanning the database for statistics and integrity.
			finish: (database) =>
				database.exec(
					`PRAGMA mmap_size = ${publicationMmapBytes}; ANALYZE; PRAGMA optimize`,
				),
			beforeReplace: () => {
				// The metadata goes first so readers always find it beside the
				// new atlas, but only after the atlas passes validation.
				publishVacuumed(buildTemporary, buildPath, {
					atlasIdentity: false,
					check: "integrity_check",
					finish: (database) => {
						if (Object.keys(provenance).length === 0) return;
						writeSqliteTables(database, {
							build_provenance: {
								strict: true,
								columns: [
									"key TEXT NOT NULL",
									"value TEXT NOT NULL",
								],
								key: ["key"],
								rows: Object.entries(provenance),
							},
						});
					},
					beforeReplace: () => closeReadOnlyDatabase(buildPath),
				});
				closeReadOnlyDatabase(path);
			},
		});
		ids.save();
	} finally {
		rmSync(temporary, { force: true });
		rmSync(buildTemporary, { force: true });
	}
	for (const id of geographyCatalogues)
		rmSync(join(artifactDirectory(root), `${id}.json`), { force: true });
	const publicRoot = artifactDirectory(root);
	for (const name of ["postcodes", "postcode-areas"])
		rmSync(join(publicRoot, name), { recursive: true, force: true });
	for (const filename of [
		"postcode-index.json",
		"postcode-index.json.gz",
		"postcode-areas.json",
		"postcode-areas.json.gz",
	])
		rmSync(join(publicRoot, filename), { force: true });
	for (const name of ["atlas-lookups", "atlas-pages", "precompiled"])
		rmSync(join(root, "public/data", name), {
			recursive: true,
			force: true,
		});
	return path;
}
