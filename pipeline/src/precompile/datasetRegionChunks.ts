import { mkdir, readFile, rename, writeFile } from "fs/promises";
import { dirname, join } from "path";
import {
	encodeCompactPayload,
	encodeDataColumns,
} from "@uk-data-atlas/catalogue/compactPayload";
import { Gazetteer } from "@uk-data-atlas/places";
import type { GazetteerCore } from "@uk-data-atlas/datasets";
import {
	lsoaLadMappingsFile,
	type PrecompiledBoundaryMappings,
} from "@uk-data-atlas/geography";
import { readAtlasLookup } from "../atlas/atlasLookups.ts";
import { BOUNDARY_CATALOG } from "@uk-data-atlas/datasets";
import {
	getProp,
	REGION_CHUNK_KEYS,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import {
	codeKeyedFieldsFor,
	type DatasetPayloadLayout,
} from "@uk-data-atlas/datasets";
import { aggregatePopulation } from "@uk-data-atlas/datasets";
import { readBaseDatasetInput } from "../catalog/baseDatasetInput.ts";

type DatasetPayload = Record<
	string,
	{ data?: Record<string, unknown>; [key: string]: unknown }
>;

type LocalElectionRecord = {
	ladCode?: string;
	electorate?: number;
	totalVotes?: number;
	partyVotes?: Record<string, number | undefined>;
};

type BoundaryPropertiesFile = {
	features?: Record<string, unknown>[];
};

type CompiledDataset = {
	load: () => Promise<unknown>;
	layout?: DatasetPayloadLayout;
};

const LOCAL_ELECTION_PARTIES = [
	"LAB",
	"CON",
	"LD",
	"GREEN",
	"REF",
	"IND",
	"DUP",
	"PC",
	"SNP",
	"SF",
	"APNI",
	"SDLP",
	"OTHER",
] as const;

const countryForCode = (code: string): RegionChunkKey | null => {
	if (code.startsWith("S")) return "Scotland";
	if (code.startsWith("W")) return "Wales";
	if (code.startsWith("N")) return "Northern Ireland";
	return null;
};

const COUNTRY_PREFIXES: Record<string, string> = {
	England: "E",
	Scotland: "S",
	Wales: "W",
	"Northern Ireland": "N",
};

const regionForLad = (gazetteer: Gazetteer, code: string) => {
	const region = gazetteer
		.ancestors(code)
		.find((entry) => entry.level === "region")?.code;
	if (region && REGION_CHUNK_KEYS.includes(region as RegionChunkKey))
		return region as RegionChunkKey;
	return countryForCode(code);
};

const ladCodeForRecord = (
	record: unknown,
	code: string,
	wardToLad: Record<string, string> = {},
) => {
	if (!record || typeof record !== "object") return null;
	const ladCode = Reflect.get(record, "ladCode");
	return typeof ladCode === "string" && ladCode !== "Unknown"
		? ladCode
		: (wardToLad[code] ?? null);
};

const regionForRecord = (
	gazetteer: Gazetteer,
	record: unknown,
	code: string,
	wardToLad?: Record<string, string>,
) => {
	const ladCode = ladCodeForRecord(record, code, wardToLad);
	return ladCode ? regionForLad(gazetteer, ladCode) : null;
};

/**
 * The LSOA → LAD lookup the browser's location filter reads for a boundary
 * year, so the chunk a record is placed in agrees with the filter.
 */
const readLsoaToLad = async (root: string, boundaryYear: number) => {
	const path = lsoaLadMappingsFile(boundaryYear);
	const parsed = JSON.parse(readAtlasLookup(root, path)) as {
		lsoaToLad?: Record<string, string>;
	};
	if (!parsed.lsoaToLad) throw new Error(`${path} holds no lsoaToLad lookup`);
	return parsed.lsoaToLad;
};

const populationTotal = (record: unknown) => {
	if (!record || typeof record !== "object") return 0;
	const total = Reflect.get(record, "total");
	if (!total || typeof total !== "object") return 0;
	return Object.values(total as Record<string, unknown>).reduce<number>(
		(sum, value) => sum + (typeof value === "number" ? value : 0),
		0,
	);
};

/**
 * Each place's population, for ordering the atlas's Locations list. Council
 * estimates cover the whole UK, where the ward data covers England and Wales,
 * so a council missing from them falls back to its wards' sum.
 */
const populationLocationSummary = (
	gazetteer: Gazetteer,
	payload: DatasetPayload,
	councilPopulations: ReadonlyMap<string, number>,
) => {
	const byLad = new Map<string, number>();
	const countries: Record<string, number> = {
		"United Kingdom": 0,
		England: 0,
		Scotland: 5_479_900,
		Wales: 0,
		"Northern Ireland": 1_903_175,
	};

	for (const dataset of Object.values(payload)) {
		for (const [wardCode, record] of Object.entries(dataset.data ?? {})) {
			const population = populationTotal(record);
			countries["United Kingdom"] += population;
			if (wardCode.startsWith("E")) countries.England += population;
			else if (wardCode.startsWith("S")) countries.Scotland += population;
			else if (wardCode.startsWith("W")) countries.Wales += population;
			else if (wardCode.startsWith("N"))
				countries["Northern Ireland"] += population;

			const ladCode =
				record && typeof record === "object"
					? Reflect.get(record, "ladCode")
					: undefined;
			if (typeof ladCode === "string")
				byLad.set(ladCode, (byLad.get(ladCode) ?? 0) + population);
		}
	}

	if (councilPopulations.size > 0) {
		for (const country of Object.keys(countries)) countries[country] = 0;
		for (const [ladCode, population] of councilPopulations) {
			countries["United Kingdom"] += population;
			const country = COUNTRY_BY_PREFIX[ladCode[0]!];
			if (country) countries[country] += population;
		}
	}

	return Object.fromEntries(
		gazetteer.places().map((location) => {
			if (location in countries) return [location, countries[location]!];
			const total = (
				gazetteer.namedLocation(location)?.memberCodes ?? []
			).reduce(
				(sum, ladCode) =>
					sum +
					(councilPopulations.get(ladCode) ??
						byLad.get(ladCode) ??
						0),
				0,
			);
			return [location, total];
		}),
	);
};

const COUNTRY_BY_PREFIX: Readonly<Record<string, string>> = {
	E: "England",
	S: "Scotland",
	W: "Wales",
	N: "Northern Ireland",
};

/** Council populations from the latest UK-wide estimates, by council code. */
const readCouncilPopulations = async (root: string) => {
	const editions = JSON.parse(
		readBaseDatasetInput(root, "population-uk"),
	) as Record<
		string,
		{ data: Record<string, { total: Record<string, number> }> }
	>;
	const latest = Object.keys(editions).sort().at(-1);
	const populations = new Map<string, number>();
	for (const [code, record] of Object.entries(
		latest ? editions[latest]!.data : {},
	))
		populations.set(
			code,
			Object.values(record.total).reduce((sum, value) => sum + value, 0),
		);
	return populations;
};

const populationPropertiesPath = (root: string, boundaryYear: number) => {
	const asset = BOUNDARY_CATALOG.ward.propertyVintages[boundaryYear];
	if (!asset)
		throw new Error(
			`Population boundary year ${boundaryYear} has no ward properties asset`,
		);
	return join(root, "public", asset.split("?")[0]!.replace(/^\//, ""));
};

const populationLocationSummaries = async (
	root: string,
	gazetteer: Gazetteer,
	payload: DatasetPayload,
	wardToLad: Record<string, string>,
) => {
	const locations = gazetteer.places();
	const locationsByLad = new Map<string, Set<string>>();
	for (const location of locations) {
		if (location === "United Kingdom" || location in COUNTRY_PREFIXES)
			continue;
		for (const ladCode of gazetteer.namedLocation(location)?.memberCodes ??
			[]) {
			const matches = locationsByLad.get(ladCode) ?? new Set<string>();
			matches.add(location);
			locationsByLad.set(ladCode, matches);
		}
	}

	const featuresForBoundary = new Map<
		number,
		Promise<Map<string, Record<string, unknown>>>
	>();
	const featureMapFor = (boundaryYear: number) => {
		let result = featuresForBoundary.get(boundaryYear);
		if (!result) {
			result = readFile(
				populationPropertiesPath(root, boundaryYear),
				"utf8",
			).then((raw) => {
				const properties = JSON.parse(raw) as BoundaryPropertiesFile;
				return new Map(
					(properties.features ?? []).flatMap((feature, index) => {
						const code = getProp(
							feature,
							BOUNDARY_CATALOG.ward.properties.code,
						);
						return code
							? [
									[
										code,
										{
											type: "Feature" as const,
											id: index,
											geometry: null,
											properties: {
												...feature,
												__populationCode: code,
											},
										},
									],
								]
							: [];
					}),
				);
			});
			featuresForBoundary.set(boundaryYear, result);
		}
		return result;
	};

	return Object.fromEntries(
		await Promise.all(
			Object.entries(payload).map(async ([datasetId, dataset]) => {
				const boundaryYear = dataset.boundaryYear;
				if (typeof boundaryYear !== "number") return [datasetId, {}];
				const featuresByCode = await featureMapFor(boundaryYear);
				const featuresByLocation = new Map(
					locations.map((location) => [location, [] as unknown[]]),
				);
				const data = dataset.data ?? {};
				for (const [code, record] of Object.entries(data)) {
					const feature = featuresByCode.get(code);
					if (!feature) continue;
					featuresByLocation.get("United Kingdom")?.push(feature);
					for (const [country, prefix] of Object.entries(
						COUNTRY_PREFIXES,
					))
						if (code.startsWith(prefix))
							featuresByLocation.get(country)?.push(feature);
					const ladCode =
						wardToLad[code] ??
						(record && typeof record === "object"
							? Reflect.get(record, "ladCode")
							: undefined);
					if (typeof ladCode !== "string") continue;
					for (const location of locationsByLad.get(ladCode) ?? [])
						featuresByLocation.get(location)?.push(feature);
				}
				return [
					datasetId,
					Object.fromEntries(
						locations.map((location) => [
							location,
							aggregatePopulation(
								featuresByLocation.get(location) as never,
								"__populationCode" as never,
								data as never,
							),
						]),
					),
				];
			}),
		),
	);
};

const locationBelongsToRegion = (
	gazetteer: Gazetteer,
	location: string,
	region: RegionChunkKey,
) => {
	if (location === "United Kingdom") return true;
	const countryPrefix = COUNTRY_PREFIXES[location];
	if (countryPrefix)
		return countryPrefix === "E"
			? region.startsWith("E")
			: countryForCode(countryPrefix) === region;
	return (gazetteer.namedLocation(location)?.memberCodes ?? []).some(
		(code) => regionForLad(gazetteer, code) === region,
	);
};

const locationAggregatesForRegion = (
	gazetteer: Gazetteer,
	aggregates: Record<string, unknown>,
	region: RegionChunkKey,
) =>
	Object.fromEntries(
		Object.entries(aggregates).filter(([location]) =>
			locationBelongsToRegion(gazetteer, location, region),
		),
	);

const localElectionAggregate = (records: LocalElectionRecord[]) => {
	const partyVotes = Object.fromEntries(
		LOCAL_ELECTION_PARTIES.map((party) => [party, 0]),
	) as Record<string, number>;
	let electorate = 0;
	let totalVotes = 0;
	for (const record of records) {
		electorate += record.electorate ?? 0;
		totalVotes += record.totalVotes ?? 0;
		for (const party of LOCAL_ELECTION_PARTIES)
			partyVotes[party] += record.partyVotes?.[party] ?? 0;
	}
	return { partyVotes, electorate, totalVotes };
};

const localElectionLocationSummaries = (
	gazetteer: Gazetteer,
	payload: DatasetPayload,
	wardToLad: Record<string, string>,
) => {
	const locations = gazetteer.places();
	const locationsByLad = new Map<string, Set<string>>();
	for (const location of locations) {
		if (location === "United Kingdom" || location in COUNTRY_PREFIXES)
			continue;
		for (const ladCode of gazetteer.namedLocation(location)?.memberCodes ??
			[]) {
			const matches = locationsByLad.get(ladCode) ?? new Set<string>();
			matches.add(location);
			locationsByLad.set(ladCode, matches);
		}
	}

	return Object.fromEntries(
		Object.entries(payload).map(([datasetId, dataset]) => {
			const recordsByLocation = new Map(
				locations.map((location) => [
					location,
					[] as LocalElectionRecord[],
				]),
			);
			for (const [code, record] of Object.entries(dataset.data ?? {})) {
				const ladCode = ladCodeForRecord(record, code, wardToLad);
				if (!ladCode) continue;
				const electionRecord = record as LocalElectionRecord;
				recordsByLocation.get("United Kingdom")?.push(electionRecord);
				for (const [country, prefix] of Object.entries(
					COUNTRY_PREFIXES,
				))
					if (ladCode.startsWith(prefix))
						recordsByLocation.get(country)?.push(electionRecord);
				for (const location of locationsByLad.get(ladCode) ?? [])
					recordsByLocation.get(location)?.push(electionRecord);
			}
			return [
				datasetId,
				Object.fromEntries(
					locations.map((location) => [
						location,
						localElectionAggregate(
							recordsByLocation.get(location) ?? [],
						),
					]),
				),
			];
		}),
	);
};

/** A map keyed by local authority, split into its authorities' regions. */
const splitByAuthorityRegion = (
	gazetteer: Gazetteer,
	values: Record<string, unknown>,
	name: string,
) => {
	const regions = new Map<RegionChunkKey, Record<string, unknown>>();
	for (const [lad, value] of Object.entries(values)) {
		const region = regionForLad(gazetteer, lad);
		if (!region)
			throw new Error(
				`${name}: authority ${lad} has no region, so no chunk would carry it`,
			);
		const regionValues = regions.get(region) ?? {};
		regionValues[lad] = value;
		regions.set(region, regionValues);
	}
	return regions;
};

const writeAtomically = async (path: string, contents: string) => {
	await mkdir(dirname(path), { recursive: true });
	const temporaryPath = `${path}.${process.pid}.tmp`;
	await writeFile(temporaryPath, contents);
	await rename(temporaryPath, path);
};

/** Build non-duplicating regional payloads for datasets that opt into chunks. */
export async function writeDatasetRegionChunks({
	root,
	datasets,
	core,
	boundaryMappings,
}: {
	root: string;
	datasets: ReadonlyMap<string, CompiledDataset>;
	core: GazetteerCore;
	boundaryMappings?: Pick<PrecompiledBoundaryMappings, "wardToLad">;
}) {
	const gazetteer = new Gazetteer(core);
	const outDir = join(root, "public", "data", "datasets", "chunks");

	for (const [file, compiled] of datasets) {
		const chunkLayout = compiled.layout?.regionChunks;
		if (!chunkLayout || chunkLayout.kind !== "regional") continue;
		const value = (await compiled.load()) as DatasetPayload;
		const locationPopulations = chunkLayout.populationSummary
			? populationLocationSummary(
					gazetteer,
					value,
					await readCouncilPopulations(root),
				)
			: undefined;
		// Also written on its own, so the atlas's Locations list can order
		// itself without waiting for a full chunk to load and parse.
		if (locationPopulations)
			await writeAtomically(
				join(outDir, file, "location-populations.json"),
				JSON.stringify(locationPopulations),
			);
		const locationAggregates =
			chunkLayout.locationAggregate === "population"
				? await populationLocationSummaries(
						root,
						gazetteer,
						value,
						boundaryMappings?.wardToLad ?? {},
					)
				: chunkLayout.locationAggregate === "localElection"
					? localElectionLocationSummaries(
							gazetteer,
							value,
							boundaryMappings?.wardToLad ?? {},
						)
					: undefined;

		// The chunks are slices of one file, and the browser merges them before
		// expanding the compact arrays. Encode once, before slicing, so that what
		// the editions record (the first year of a year array) is the same in
		// every chunk rather than chosen from each chunk's own records.
		const encoded = encodeCompactPayload(value) as DatasetPayload;

		// Keep each record in precisely one partition. The chunk metadata and JSON
		// strings are built per region below, so twelve full output objects never
		// need to coexist in memory.
		const recordsByDataset = new Map<
			string,
			Map<RegionChunkKey, Record<string, unknown>>
		>();
		for (const [datasetId, dataset] of Object.entries(encoded)) {
			if (!dataset.data) continue;
			const records = new Map<RegionChunkKey, Record<string, unknown>>();
			const lsoaToLad =
				chunkLayout.lsoaToLad &&
				typeof dataset.boundaryYear === "number"
					? await readLsoaToLad(root, dataset.boundaryYear)
					: undefined;
			const unplaced: string[] = [];
			for (const [code, record] of Object.entries(dataset.data)) {
				const lad = lsoaToLad?.[code];
				const region =
					(lad ? regionForLad(gazetteer, lad) : null) ??
					regionForRecord(
						gazetteer,
						record,
						code,
						chunkLayout.wardToLadFallback
							? (boundaryMappings?.wardToLad ?? {})
							: undefined,
					);
				if (!region) {
					unplaced.push(code);
					continue;
				}
				const regionRecords = records.get(region) ?? {};
				regionRecords[code] = record;
				records.set(region, regionRecords);
			}
			// An LSOA left out of every chunk would vanish from the map for a
			// regional view while still present in the complete file.
			if (chunkLayout.lsoaToLad && unplaced.length > 0)
				throw new Error(
					`${file}: ${unplaced.length} ${datasetId} records have no region ` +
						`(${unplaced.slice(0, 5).join(", ")}) so no chunk would carry them`,
				);
			recordsByDataset.set(datasetId, records);
		}

		const authorityFields = new Map(
			Object.entries(encoded).map(([datasetId, dataset]) => [
				datasetId,
				(chunkLayout.localAuthorityFields ?? []).flatMap((field) => {
					const values = dataset[field];
					if (!values || typeof values !== "object") return [];
					return [
						{
							field,
							regions: splitByAuthorityRegion(
								gazetteer,
								values as Record<string, unknown>,
								`${file} ${datasetId} ${field}`,
							),
						},
					];
				}),
			]),
		);

		for (const region of REGION_CHUNK_KEYS) {
			const chunk: DatasetPayload = {};
			for (const [datasetId, dataset] of Object.entries(encoded)) {
				if (!dataset.data) continue;
				const data = recordsByDataset.get(datasetId)?.get(region) ?? {};
				const codeKeyedFields = Object.fromEntries(
					codeKeyedFieldsFor(compiled.layout).flatMap((field) => {
						if (field === "data") return [];
						const values = dataset[field];
						if (
							!values ||
							typeof values !== "object" ||
							Array.isArray(values)
						)
							return [];
						return [
							[
								field,
								Object.fromEntries(
									Object.entries(values).filter(
										([code]) => code in data,
									),
								),
							],
						];
					}),
				);
				const regionalAggregates = locationAggregates?.[datasetId]
					? locationAggregatesForRegion(
							gazetteer,
							locationAggregates[datasetId] as Record<
								string,
								unknown
							>,
							region,
						)
					: undefined;
				chunk[datasetId] = {
					...dataset,
					...(locationPopulations && { locationPopulations }),
					...(regionalAggregates && {
						locationAggregates: regionalAggregates,
					}),
					...codeKeyedFields,
					...Object.fromEntries(
						(authorityFields.get(datasetId) ?? []).map(
							({ field, regions }) => [
								field,
								regions.get(region) ?? {},
							],
						),
					),
					data,
				};
			}

			// Columns are chosen per chunk, after slicing, as they only describe
			// the records a chunk holds. The browser expands each chunk before
			// merging them.
			const json = JSON.stringify(encodeDataColumns(chunk));
			const relative = join(file, `${region}.json`);
			await writeAtomically(join(outDir, relative), json);
		}
	}
}
