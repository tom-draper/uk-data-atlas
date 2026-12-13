import { sourceDir } from "@uk-data-atlas/datasets";
import { isMainModule } from "../lib/entrypoint.ts";
import { buildLog, formatCount, repoPath } from "@uk-data-atlas/atlas-db";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { csvRecords } from "@uk-data-atlas/artifacts";

/**
 * Download a Scottish statistical geography's parents from the Scottish
 * Government's statistics.gov.scot linked data, as a GeoJSON lookup with the
 * meta.json every source under data/ carries. Each area of a collection is
 * written with the code and name of the parent its record declares, ordered
 * by code. The parent is the record's `parentcode`, or, for a source naming a
 * `parentEntity`, its one `within` area of that entity, so a re-download is byte-identical while
 * the publisher has not changed the records. The endpoint refuses to order
 * a whole collection itself, so the rows are sorted here.
 */
const ENDPOINT = "https://statistics.gov.scot/sparql.csv";
// statistics.gov.scot was retired in 2026 and now redirects to data.gov.scot,
// so the SCOTTISH_LOOKUPS below are held as their last snapshots. New
// lookups read the Scottish Government's 2022 data zone lookup table instead.

export type ScottishLookupSource = {
	/** The statistics.gov.scot collection, such as `data-zones-2011`. */
	collection: string;
	/** Directory under data/lookups, such as `data-zone-to-intermediate-zone/2011-sc`. */
	directory: string;
	/** The file written, named for its content since none was published. */
	file: string;
	title: string;
	description: string;
	temporalCoverage: string;
	/**
	 * The statistical entity of the parent, such as `S12` for council areas,
	 * read from the record's `within` areas. Omitted to read `parentcode`.
	 */
	parentEntity?: string;
	/** Property names for the area and its parent, such as `DZ11CD`. */
	columns: {
		code: string;
		name: string;
		parentCode: string;
		parentName: string;
	};
};

export const SCOTTISH_LOOKUPS: ScottishLookupSource[] = [
	{
		collection: "data-zones-2011",
		directory: "data-zone-to-intermediate-zone/2011-sc",
		file: "DZ11_IZ11_SC_LU.geojson",
		title: "2011 data zone to 2011 intermediate zone (Scotland)",
		description:
			"The Scottish Government's record of the intermediate zone each 2011 data zone belongs to. Intermediate zones are built from whole data zones.",
		temporalCoverage: "2011",
		columns: {
			code: "DZ11CD",
			name: "DZ11NM",
			parentCode: "IZ11CD",
			parentName: "IZ11NM",
		},
	},
	{
		collection: "intermediate-zones-2011",
		directory: "intermediate-zone-to-local-authority/2011-sc",
		file: "IZ11_CA_SC_LU.geojson",
		title: "2011 intermediate zone to council area (Scotland)",
		description:
			"The Scottish Government's record of the council area each 2011 intermediate zone belongs to, under the council area codes current on statistics.gov.scot.",
		temporalCoverage: "2011",
		columns: {
			code: "IZ11CD",
			name: "IZ11NM",
			parentCode: "CACD",
			parentName: "CANM",
		},
	},
	{
		collection: "data-zones-2022",
		directory: "data-zone-to-local-authority/2022-sc",
		file: "DZ22_CA_SC_LU.geojson",
		title: "2022 data zone to council area (Scotland)",
		description:
			"The Scottish Government's record of the council area each 2022 data zone lies within. Data zones are built within council areas.",
		temporalCoverage: "2022",
		parentEntity: "S12",
		columns: {
			code: "DZ22CD",
			name: "DZ22NM",
			parentCode: "CACD",
			parentName: "CANM",
		},
	},
	{
		collection: "data-zones-2022",
		directory: "data-zone-to-ward/2022-sc",
		file: "DZ22_MMW_SC_LU.geojson",
		title: "2022 data zone to multi-member ward (Scotland)",
		description:
			"The Scottish Government's record of the multi-member ward each 2022 data zone is assigned to.",
		temporalCoverage: "2022",
		parentEntity: "S13",
		columns: {
			code: "DZ22CD",
			name: "DZ22NM",
			parentCode: "MMWCD",
			parentName: "MMWNM",
		},
	},
	{
		collection: "data-zones-2022",
		directory: "data-zone-to-constituency/2022-sc",
		file: "DZ22_UKPC_SC_LU.geojson",
		title: "2022 data zone to UK Parliament constituency (Scotland)",
		description:
			"The Scottish Government's record of the UK Parliament constituency each 2022 data zone is assigned to.",
		temporalCoverage: "2022",
		parentEntity: "S14",
		columns: {
			code: "DZ22CD",
			name: "DZ22NM",
			parentCode: "UKPCCD",
			parentName: "UKPCNM",
		},
	},
	{
		collection: "data-zones-2022",
		directory: "data-zone-to-scottish-parliamentary-constituency/2022-sc",
		file: "DZ22_SPC_SC_LU.geojson",
		title: "2022 data zone to Scottish Parliament constituency (Scotland)",
		description:
			"The Scottish Government's record of the Scottish Parliament constituency each 2022 data zone is assigned to.",
		temporalCoverage: "2022",
		parentEntity: "S16",
		columns: {
			code: "DZ22CD",
			name: "DZ22NM",
			parentCode: "SPCCD",
			parentName: "SPCNM",
		},
	},
];

const query = ({ collection, parentEntity }: ScottishLookupSource) => `
PREFIX foi: <http://publishmydata.com/def/ontology/foi/>
PREFIX sg: <http://statistics.data.gov.uk/def/statistical-geography#>
PREFIX se: <http://statistics.data.gov.uk/def/statistical-entity#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?code ?name ?parentCode ?parentName WHERE {
  ?area foi:memberOf <http://statistics.gov.scot/def/foi/collection/${collection}> ;
        skos:notation ?code ;
        rdfs:label ?name ;
        ${parentEntity ? "foi:within" : "sg:parentcode"} ?parent .${
			parentEntity
				? `
  ?parent se:code <http://statistics.gov.scot/id/statistical-entity/${parentEntity}> .`
				: ""
		}
  ?parent skos:notation ?parentCode ;
          rdfs:label ?parentName .
}`;

export const fetchScottishLookup = async (
	repositoryRoot: string,
	source: ScottishLookupSource,
	retrieved = new Date().toISOString().slice(0, 10),
) => {
	const text = query(source);
	const sourceUrl = `${ENDPOINT}?query=${encodeURIComponent(text)}`;
	const response = await fetch(sourceUrl);
	if (!response.ok)
		throw new Error(
			`${response.status} ${response.statusText} for ${source.directory}`,
		);
	const [header, ...rows] = csvRecords(await response.text());
	if (header?.join(",") !== "code,name,parentCode,parentName")
		throw new Error(`${source.directory}: unexpected columns ${header}`);
	rows.sort(([left], [right]) => left!.localeCompare(right!));
	const codes = new Set<string>();
	const features: LookupFeature[] = rows.map(
		([code, name, parentCode, parentName]) => {
			if (!code || !name || !parentCode || !parentName)
				throw new Error(
					`${source.directory}: incomplete row for ${code}`,
				);
			// One parent per area: a second would mean the record is not a
			// hierarchy, and the build should not have to find that out.
			if (codes.has(code))
				throw new Error(`${source.directory}: ${code} has two parents`);
			codes.add(code);
			const { columns } = source;
			return {
				type: "Feature",
				geometry: null,
				properties: {
					[columns.code]: code,
					[columns.name]: name,
					[columns.parentCode]: parentCode,
					[columns.parentName]: parentName,
				},
			};
		},
	);
	return writeLookup(
		repositoryRoot,
		source,
		features,
		sourceUrl,
		`Queried from the statistics.gov.scot SPARQL endpoint as the ${features.length} areas of the ${source.collection} collection with the code and label of each one's ${source.parentEntity ? `${source.parentEntity} within area` : "parentcode"}, ordered by code.`,
		retrieved,
	);
};

type LookupFeature = {
	type: "Feature";
	geometry: null;
	properties: Record<string, string>;
};

type LookupDescription = Pick<
	ScottishLookupSource,
	"directory" | "file" | "title" | "description" | "temporalCoverage"
>;

const writeLookup = (
	repositoryRoot: string,
	source: LookupDescription,
	features: LookupFeature[],
	sourceUrl: string,
	note: string,
	retrieved: string,
) => {
	const directory = join(
		repositoryRoot,
		"data/source",
		sourceDir("lookups", source.directory),
	);
	mkdirSync(directory, { recursive: true });
	writeFileSync(
		join(directory, source.file),
		JSON.stringify({ type: "FeatureCollection", features }),
	);
	writeFileSync(
		join(directory, "meta.json"),
		`${JSON.stringify(
			{
				id: source.directory.split("/").at(-1),
				kind: "lookup",
				title: source.title,
				description: source.description,
				publisher: "Scottish Government",
				sourceUrl,
				retrieved,
				temporalCoverage: source.temporalCoverage,
				licence: {
					name: "Open Government Licence v3.0",
					url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
				},
				files: [{ path: source.file, role: "source", note }],
			},
			null,
			"\t",
		)}\n`,
	);
	return { path: join(directory, source.file), rows: features.length };
};

/**
 * The Scottish Government's 2022 data zone lookup: one row per 2022 data
 * zone with the code and name of every area it is assigned to. It is
 * published in Windows-1252, and some names carry a trailing no-break space.
 */
const DATA_ZONE_LOOKUP_2022 =
	"https://data.gov.scot/dataset/2022_data_zone_lookup/resource/81b010f5-0207-4ee5-bd2d-e7821aa6a3dc/download";

export type ScottishLookupTableSource = LookupDescription & {
	/** The table's column prefixes for the area and its parent, such as `IZ22`. */
	from: string;
	to: string;
	/** Property names for the area and its parent, such as `IZ22CD`. */
	columns: ScottishLookupSource["columns"];
};

export const SCOTTISH_LOOKUP_TABLES: ScottishLookupTableSource[] = [
	{
		directory: "data-zone-to-intermediate-zone/2022-sc",
		file: "DZ22_IZ22_SC_LU.geojson",
		title: "2022 data zone to 2022 intermediate zone (Scotland)",
		description:
			"The Scottish Government's record of the intermediate zone each 2022 data zone belongs to. Intermediate zones are built from whole data zones.",
		temporalCoverage: "2022",
		from: "DZ22",
		to: "IZ22",
		columns: {
			code: "DZ22CD",
			name: "DZ22NM",
			parentCode: "IZ22CD",
			parentName: "IZ22NM",
		},
	},
	{
		directory: "intermediate-zone-to-local-authority/2022-sc",
		file: "IZ22_CA_SC_LU.geojson",
		title: "2022 intermediate zone to council area (Scotland)",
		description:
			"The council area each 2022 intermediate zone lies within, read from the Scottish Government's 2022 data zone lookup. Intermediate zones are built within council areas.",
		temporalCoverage: "2022",
		from: "IZ22",
		to: "LA",
		columns: {
			code: "IZ22CD",
			name: "IZ22NM",
			parentCode: "CACD",
			parentName: "CANM",
		},
	},
	{
		directory: "intermediate-zone-to-scottish-health-board/2022-sc",
		file: "IZ22_HB_SC_LU.geojson",
		title: "2022 intermediate zone to health board (Scotland)",
		description:
			"The NHS health board each 2022 intermediate zone lies within, read from the Scottish Government's 2022 data zone lookup. Health boards are built from whole council areas.",
		temporalCoverage: "2022",
		from: "IZ22",
		to: "HB",
		columns: {
			code: "IZ22CD",
			name: "IZ22NM",
			parentCode: "HBCD",
			parentName: "HBNM",
		},
	},
	{
		directory:
			"intermediate-zone-to-health-and-social-care-partnership/2022-sc",
		file: "IZ22_HSCP_SC_LU.geojson",
		title: "2022 intermediate zone to health and social care partnership (Scotland)",
		description:
			"The health and social care partnership each 2022 intermediate zone lies within, read from the Scottish Government's 2022 data zone lookup. Partnerships are built from whole council areas.",
		temporalCoverage: "2022",
		from: "IZ22",
		to: "HIA",
		columns: {
			code: "IZ22CD",
			name: "IZ22NM",
			parentCode: "HSCPCD",
			parentName: "HSCPNM",
		},
	},
	{
		directory:
			"local-authority-to-health-and-social-care-partnership/2022-sc",
		file: "CA_HSCP_SC_LU.geojson",
		title: "Council area to health and social care partnership (Scotland)",
		description:
			"The health and social care partnership each council area belongs to, read from the Scottish Government's 2022 data zone lookup. Clackmannanshire and Stirling share one partnership.",
		temporalCoverage: "2022",
		from: "LA",
		to: "HIA",
		columns: {
			code: "CACD",
			name: "CANM",
			parentCode: "HSCPCD",
			parentName: "HSCPNM",
		},
	},
	{
		directory:
			"health-and-social-care-partnership-to-scottish-health-board/2022-sc",
		file: "HSCP_HB_SC_LU.geojson",
		title: "Health and social care partnership to health board (Scotland)",
		description:
			"The NHS health board each health and social care partnership lies within, read from the Scottish Government's 2022 data zone lookup.",
		temporalCoverage: "2022",
		from: "HIA",
		to: "HB",
		columns: {
			code: "HSCPCD",
			name: "HSCPNM",
			parentCode: "HBCD",
			parentName: "HBNM",
		},
	},
];

/**
 * Write one area-to-parent lookup from the 2022 data zone lookup table, one
 * row per distinct area ordered by code. An area the table assigns to two
 * parents is an error, since the lookup is read as a hierarchy.
 */
export const fetchScottishLookupTable = async (
	repositoryRoot: string,
	source: ScottishLookupTableSource,
	table: string[][],
	retrieved = new Date().toISOString().slice(0, 10),
) => {
	const [header, ...rows] = table;
	const column = (name: string) => {
		const index = header?.indexOf(name) ?? -1;
		if (index < 0)
			throw new Error(
				`${source.directory}: no ${name} column in the table`,
			);
		return index;
	};
	const indices = [
		column(`${source.from}_Code`),
		column(`${source.from}_Name`),
		column(`${source.to}_Code`),
		column(`${source.to}_Name`),
	];
	const parents = new Map<string, string[]>();
	for (const row of rows) {
		const [code, name, parentCode, parentName] = indices.map((index) =>
			(row[index] ?? "").trim(),
		);
		if (!code || !name || !parentCode || !parentName)
			throw new Error(`${source.directory}: incomplete row for ${code}`);
		const record = [code, name, parentCode, parentName];
		const seen = parents.get(code);
		if (seen && seen.join("\u0000") !== record.join("\u0000"))
			throw new Error(`${source.directory}: ${code} has two parents`);
		parents.set(code, record);
	}
	const { columns } = source;
	const features: LookupFeature[] = [...parents.values()]
		.sort(([left], [right]) => left!.localeCompare(right!))
		.map(([code, name, parentCode, parentName]) => ({
			type: "Feature",
			geometry: null,
			properties: {
				[columns.code]: code!,
				[columns.name]: name!,
				[columns.parentCode]: parentCode!,
				[columns.parentName]: parentName!,
			},
		}));
	return writeLookup(
		repositoryRoot,
		source,
		features,
		DATA_ZONE_LOOKUP_2022,
		`Read from the Scottish Government's 2022 data zone lookup on data.gov.scot as the ${features.length} distinct ${source.from} areas with the code and name of the ${source.to} area each is assigned to, ordered by code, names trimmed.`,
		retrieved,
	);
};

export const downloadDataZoneLookup2022 = async () => {
	const response = await fetch(DATA_ZONE_LOOKUP_2022);
	if (!response.ok)
		throw new Error(
			`${response.status} ${response.statusText} for ${DATA_ZONE_LOOKUP_2022}`,
		);
	return csvRecords(
		new TextDecoder("windows-1252").decode(await response.arrayBuffer()),
	);
};

const scriptPath = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url)) {
	const repositoryRoot = resolve(dirname(scriptPath), "../../..");
	// Directories named on the command line limit the download to those
	// sources, so adding one does not refresh the others' snapshots.
	const only = process.argv.slice(2);
	const selected = <T extends { directory: string }>(sources: T[]) =>
		sources.filter(
			({ directory }) => only.length === 0 || only.includes(directory),
		);
	for (const source of selected(SCOTTISH_LOOKUPS)) {
		const { path, rows } = await fetchScottishLookup(
			repositoryRoot,
			source,
		);
		buildLog.info(`Wrote ${formatCount(rows)} rows to ${repoPath(path)}`);
	}
	const tables = selected(SCOTTISH_LOOKUP_TABLES);
	if (tables.length > 0) {
		const table = await downloadDataZoneLookup2022();
		for (const source of tables) {
			const { path, rows } = await fetchScottishLookupTable(
				repositoryRoot,
				source,
				table,
			);
			buildLog.info(
				`Wrote ${formatCount(rows)} rows to ${repoPath(path)}`,
			);
		}
	}
}
