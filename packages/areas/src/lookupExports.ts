import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import type { AreaRecord } from "./areaInventory.ts";
import { sha256 } from "@uk-data-atlas/artifacts";

export type LookupCrosswalk = {
	id: string;
	contentHash: string;
	method: string;
	from: { geography: string; boundaryRelease: string };
	to: { geography: string; boundaryRelease: string };
	records: Array<{
		source: { code: string; labels: string[] };
		targets: Array<
			| { code: string; labels: string[] }
			| {
					code: string;
					labels: string[];
					weight: number;
					sourceShare: number;
					targetShare: number;
					overlapAreaM2?: number;
					population?: number;
			  }
		>;
	}>;
};

export type LookupNamedLocations = {
	contentHash: string;
	locations: Array<{
		id: string;
		label: string;
		kind: string;
		definitionRevision: number;
		memberGeography: string;
		memberCodes: string[];
		memberAssertions?: Array<{
			code: string;
			validity: { from: string | null; to: string | null };
		}>;
		validity: { from: string | null; to: string | null };
	}>;
};

export type LookupFormat = "csv" | "ndjson";

export const LOOKUP_FORMATS: LookupFormat[] = ["csv", "ndjson"];

type Value = string | number | string[] | null;

export type LookupColumn = {
	name: string;
	/** `string[]` is an array in NDJSON and joined with " | " in CSV. */
	type: "string" | "number" | "string[]";
	/** True when every row has a value, which the build checks; otherwise it may be empty. */
	required: boolean;
	description: string;
};

export type LookupTable = {
	id: string;
	kind: "area-identities" | "crosswalk" | "named-location-members";
	title: string;
	/** The published artifact the rows are read from, with its hash. */
	source: { artifact: string; contentHash: string };
	columns: LookupColumn[];
	/**
	 * Made as they are read, and again on each pass: a national crosswalk has
	 * hundreds of thousands, far larger as objects than the records they are
	 * read from.
	 */
	rows: Iterable<Record<string, Value>>;
};

export type LookupManifest = {
	schemaVersion: 1;
	contentHash: string;
	lookups: Array<
		Omit<LookupTable, "rows"> & {
			rowCount: number;
			formats: Record<
				LookupFormat,
				{
					contentType: string;
					bytes: number;
					contentHash: string;
					href: string;
				}
			>;
		}
	>;
};

const rereadable = <T>(rows: () => Generator<T>): Iterable<T> => ({
	[Symbol.iterator]: rows,
});

const column = (
	name: string,
	type: LookupColumn["type"],
	description: string,
	required = true,
): LookupColumn => ({ name, type, required, description });

/** Every identity in one boundary release, with any Welsh or other alias. */
export const areaIdentityTable = (release: {
	geography: string;
	boundaryRelease: string;
	artifact: string;
	contentHash: string;
	areas: readonly AreaRecord[];
}): LookupTable => ({
	id: `areas-${release.geography}-${release.boundaryRelease}`,
	kind: "area-identities",
	title: `Area identities, ${release.geography} ${release.boundaryRelease}`,
	source: { artifact: release.artifact, contentHash: release.contentHash },
	columns: [
		column("geography", "string", "The geography the release publishes."),
		column("boundaryRelease", "string", "The boundary release."),
		column("code", "string", "The official area code."),
		column("name", "string", "The area's name in the release."),
		column(
			"aliases",
			"string[]",
			"Other names the release gives the area, such as a Welsh name.",
			false,
		),
	],
	rows: rereadable(function* () {
		for (const area of release.areas)
			yield {
				geography: release.geography,
				boundaryRelease: release.boundaryRelease,
				code: area.code,
				name: area.name,
				aliases: area.aliases ?? [],
			};
	}),
});

/**
 * A crosswalk flattened to one row per source and target pair. Hierarchy is
 * published this way too: a clean-containment crosswalk gives each child its
 * one parent.
 */
export const crosswalkTable = (
	crosswalk: LookupCrosswalk,
	artifact: string,
): LookupTable => {
	const peopleWeighted =
		crosswalk.method === "population-overlap" ||
		crosswalk.method === "postcode-overlap";
	const weighted = crosswalk.method === "area-overlap" || peopleWeighted;
	// A population overlap's shares are of people, not land.
	const share = peopleWeighted ? "population" : "area";
	return {
		id: `crosswalk-${crosswalk.id}`,
		kind: "crosswalk",
		title: `Crosswalk, ${crosswalk.id}`,
		source: { artifact, contentHash: crosswalk.contentHash },
		columns: [
			column(
				"crosswalkId",
				"string",
				"The crosswalk the row belongs to.",
			),
			column(
				"method",
				"string",
				"How the relationship was established, such as clean-containment or area-overlap.",
			),
			column("fromGeography", "string", "The source side's geography."),
			column(
				"fromBoundaryRelease",
				"string",
				"The source side's release.",
			),
			column("sourceCode", "string", "The source area's code."),
			column(
				"sourceLabels",
				"string[]",
				"The source area's names in the input.",
			),
			column("toGeography", "string", "The target side's geography."),
			column("toBoundaryRelease", "string", "The target side's release."),
			column("targetCode", "string", "The target area's code."),
			column(
				"targetLabels",
				"string[]",
				"The target area's names in the input.",
			),
			column(
				"weight",
				"number",
				"The share of the source to apportion to this target, where the crosswalk provides weights.",
				weighted,
			),
			column(
				"sourceShare",
				"number",
				`The share of the source ${share} inside the target, for a weighted overlap.`,
				weighted,
			),
			column(
				"targetShare",
				"number",
				`The share of the target ${share} inside the source, for a weighted overlap.`,
				weighted,
			),
			column(
				"overlapAreaM2",
				"number",
				"The overlapping area in square metres, where available for a weighted overlap.",
				weighted && crosswalk.method !== "postcode-overlap",
			),
			column(
				"population",
				"number",
				"The people in the overlap, from the crosswalk's population building blocks or postcodes.",
				peopleWeighted,
			),
		],
		rows: rereadable(function* () {
			for (const record of crosswalk.records)
				for (const target of record.targets) {
					const overlap =
						"weight" in target
							? (target as {
									weight: number;
									sourceShare: number;
									targetShare: number;
									overlapAreaM2?: number;
									population?: number;
								})
							: undefined;
					yield {
						crosswalkId: crosswalk.id,
						method: crosswalk.method,
						fromGeography: crosswalk.from.geography,
						fromBoundaryRelease: crosswalk.from.boundaryRelease,
						sourceCode: record.source.code,
						sourceLabels: record.source.labels,
						toGeography: crosswalk.to.geography,
						toBoundaryRelease: crosswalk.to.boundaryRelease,
						targetCode: target.code,
						targetLabels: target.labels,
						weight: overlap?.weight ?? null,
						sourceShare: overlap?.sourceShare ?? null,
						targetShare: overlap?.targetShare ?? null,
						overlapAreaM2: overlap?.overlapAreaM2 ?? null,
						population: overlap?.population ?? null,
					};
				}
		}),
	};
};

/** Every curated named location, one row per member code. */
export const namedLocationMembersTable = (
	inventory: LookupNamedLocations,
	artifact: string,
): LookupTable => ({
	id: "named-location-members",
	kind: "named-location-members",
	title: "Named location membership",
	source: { artifact, contentHash: inventory.contentHash },
	columns: [
		column("locationId", "string", "The named location's id."),
		column("label", "string", "The named location's label."),
		column(
			"kind",
			"string",
			"How the location is defined: country, region, combined-authority or county for an area ONS defines, ceremonial-county or historic-county for a county built from Ordnance Survey boundaries, or editorial-grouping for a curated grouping that is not an official area.",
		),
		column(
			"definitionRevision",
			"number",
			"The curated definition revision for this location.",
		),
		column(
			"memberGeography",
			"string",
			"The geography whose area codes define the location.",
		),
		column("memberCode", "string", "The official code of one member area."),
		column(
			"validFrom",
			"string",
			"The first date this definition is known to apply, when supplied by the curator.",
			false,
		),
		column(
			"validTo",
			"string",
			"The first date this definition is known not to apply, when supplied by the curator.",
			false,
		),
	],
	rows: rereadable(function* () {
		for (const location of inventory.locations)
			for (const {
				code: memberCode,
				validity,
			} of location.memberAssertions ??
				location.memberCodes.map((code) => ({
					code,
					validity: location.validity,
				})))
				yield {
					locationId: location.id,
					label: location.label,
					kind: location.kind,
					definitionRevision: location.definitionRevision,
					memberGeography: location.memberGeography,
					memberCode,
					validFrom: validity.from,
					validTo: validity.to,
				};
	}),
});

const csvCell = (value: Value) => {
	const text =
		value === null
			? ""
			: Array.isArray(value)
				? value.join(" | ")
				: String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const LOOKUP_CONTENT_TYPES: Record<LookupFormat, string> = {
	csv: "text/csv; charset=utf-8",
	ndjson: "application/x-ndjson; charset=utf-8",
};

const RENDER_BATCH_ROWS = 1024;

function* lookupChunks(table: LookupTable, format: LookupFormat) {
	const names = table.columns.map((entry) => entry.name);
	const lines: string[] = [];
	if (format === "csv") lines.push(`${names.join(",")}\n`);
	const cells = new Array<string>(names.length);
	// Initialize the properties in the declared order, including any that
	// are absent from individual rows. Each row is serialized before reuse.
	const record: Record<string, Value> = Object.fromEntries(
		names.map((name) => [name, null]),
	);
	const previousValues = new Array<Value | undefined>(names.length);
	for (const row of table.rows) {
		if (format === "csv") {
			for (let index = 0; index < names.length; index++) {
				const value = row[names[index]!] ?? null;
				if (value !== previousValues[index] || Array.isArray(value)) {
					cells[index] = csvCell(value);
					previousValues[index] = value;
				}
			}
			lines.push(`${cells.join(",")}\n`);
		} else {
			for (const name of names) record[name] = row[name] ?? null;
			lines.push(`${JSON.stringify(record)}\n`);
		}
		if (lines.length === RENDER_BATCH_ROWS) {
			yield lines.join("");
			lines.length = 0;
		}
	}
	if (lines.length > 0) yield lines.join("");
}

/** Renders a lookup table. The same table always renders the same bytes. */
export const renderLookup = (table: LookupTable, format: LookupFormat) => {
	return {
		contentType: LOOKUP_CONTENT_TYPES[format],
		body: [...lookupChunks(table, format)].join(""),
	};
};

/**
 * The same bytes gzipped as they are rendered, with the hash of the text. The
 * largest lookup is 80 MB of text, which is never held whole.
 */
export const renderLookupGzip = async (
	table: LookupTable,
	format: LookupFormat,
) => {
	const hash = createHash("sha256");
	const compressed: Buffer[] = [];
	await pipeline(
		lookupChunks(table, format),
		async function* (chunks: AsyncIterable<string>) {
			for await (const chunk of chunks) {
				const encoded = Buffer.from(chunk, "utf8");
				hash.update(encoded);
				yield encoded;
			}
		},
		createGzip({ level: 4 }),
		async (chunks: AsyncIterable<Buffer>) => {
			for await (const chunk of chunks) compressed.push(chunk);
		},
	);
	return {
		gzip: Buffer.concat(compressed),
		contentHash: `sha256:${hash.digest("hex")}`,
	};
};

const describeLookup = (table: LookupTable, format: LookupFormat) => {
	const hash = createHash("sha256");
	let bytes = 0;
	for (const chunk of lookupChunks(table, format)) {
		const encoded = Buffer.from(chunk, "utf8");
		bytes += encoded.byteLength;
		hash.update(encoded);
	}
	return {
		contentType: LOOKUP_CONTENT_TYPES[format],
		bytes,
		contentHash: `sha256:${hash.digest("hex")}`,
		href: `/v1/lookups/${table.id}?format=${format}`,
	};
};

/**
 * Compile the manifest from tables given one at a time. A table's rows are
 * rendered and counted as it arrives and are not kept, so the largest table
 * is the most held at once, however many there are.
 */
export const compileLookupManifest = (
	tables: Iterable<LookupTable>,
): LookupManifest => {
	const ids = new Set<string>();
	const lookups: LookupManifest["lookups"] = [];
	for (const { rows, ...table } of tables) {
		if (ids.has(table.id)) {
			throw new Error("Each lookup must have a unique id.");
		}
		ids.add(table.id);
		const required = table.columns.filter((entry) => entry.required);
		let rowCount = 0;
		for (const row of rows) {
			rowCount += 1;
			for (const { name } of required) {
				const value = row[name];
				if (
					value === null ||
					value === undefined ||
					value === "" ||
					(Array.isArray(value) && value.length === 0)
				)
					throw new Error(
						`${table.id}: required column ${name} is empty in some rows.`,
					);
			}
		}
		lookups.push({
			...table,
			rowCount,
			formats: Object.fromEntries(
				LOOKUP_FORMATS.map((format) => [
					format,
					describeLookup({ ...table, rows }, format),
				]),
			) as LookupManifest["lookups"][number]["formats"],
		});
	}
	lookups.sort((left, right) => left.id.localeCompare(right.id));
	return {
		schemaVersion: 1,
		contentHash: sha256(JSON.stringify({ schemaVersion: 1, lookups })),
		lookups,
	};
};

export const lookupBodyHash = sha256;
