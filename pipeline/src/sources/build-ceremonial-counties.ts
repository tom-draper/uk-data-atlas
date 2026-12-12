import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { merge } from "topojson-client";
import { topology } from "topojson-server";
import { geometryBounds, toWgs84Geometry } from "@uk-data-atlas/geography";
import type { GeoJsonGeometry } from "@uk-data-atlas/geometry";
import { readShapefileFeatures } from "@uk-data-atlas/geometry/shapefile";
import {
	assignAuthority,
	SCOTTISH_LIEUTENANCY_AREAS,
	type CountyShape,
} from "@uk-data-atlas/places";
import { sourceDir } from "@uk-data-atlas/datasets";
import { buildLog } from "@uk-data-atlas/atlas-db";
import { isMainModule } from "../lib/entrypoint.ts";
import { readJsonSync } from "../lib/json.ts";

/**
 * Ceremonial counties as a boundary release, built from sources already held:
 * each December 2025 local authority district of England and Wales is placed
 * in the Ordnance Survey Boundary-Line county holding most of its area, and
 * the districts of a county are dissolved into one polygon. The lines are
 * therefore the districts' own generalised lines, so a county nests exactly
 * in the map and in conversion, and a district a county boundary splits, as
 * the Tees splits Stockton-on-Tees, lies wholly in its larger part.
 *
 * Ceremonial counties have no GSS codes. Each is given one in the GSS shape
 * under entity E88 or W88, which ONS has not allocated, numbered in name order
 * within its country.
 */

const RELEASE = "2025-12-ew-bgc";
const LAD_RELEASE = "2025-12-uk-bgc";
const LOOKUP_RELEASE = "2025-12-ew";
const FILE = "CCTY_DEC_2025_EW_BGC.geojson";
const LOOKUP_FILE = "LAD25_CCTY25_EW_LU.geojson";
const ENTITY = { E: "E88", W: "W88" } as const;

/** The names people use, where Boundary-Line's differ. */
const NAMES: Record<string, string> = {
	"City and County of the City of London": "City of London",
	Durham: "County Durham",
	"Tyne & Wear": "Tyne and Wear",
};

type Feature = {
	type: "Feature";
	properties: Record<string, unknown>;
	geometry: GeoJsonGeometry;
};

const round = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(round)
		: typeof value === "number"
			? Math.round(value * 1e6) / 1e6
			: value;

const readCounties = (root: string): CountyShape[] =>
	readShapefileFeatures(
		join(
			root,
			"data/source",
			sourceDir(
				"ceremonial-counties",
				"source",
				"Boundary-line-ceremonial-counties_region.shp",
			),
		),
	)
		.filter(
			({ properties }) =>
				!SCOTTISH_LIEUTENANCY_AREAS.has(properties.NAME!),
		)
		.map(({ properties, geometry }) => {
			const wgs84 = toWgs84Geometry(geometry, "EPSG:27700");
			return {
				name: properties.NAME!,
				geometry: wgs84,
				bounds: geometryBounds(wgs84)!,
			};
		});

const readDistricts = (root: string): Feature[] => {
	const directory = join(
		root,
		"data/source/boundaries/local-authority",
		LAD_RELEASE,
	);
	const file = readdirSync(directory).find((name) =>
		name.endsWith(".geojson"),
	);
	if (!file) throw new Error(`No GeoJSON in ${directory}`);
	const { features } = readJsonSync(join(directory, file)) as {
		features: Feature[];
	};
	return features.filter((feature) =>
		/^[EW]/.test(String(feature.properties.LAD25CD)),
	);
};

const licence = {
	name: "Open Government Licence v3.0",
	url: "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

/** Leaves an identical file untouched, so a downloaded release still matches. */
const writeJson = (path: string, value: unknown, indent?: string) => {
	const text = JSON.stringify(value, null, indent) + "\n";
	if (existsSync(path) && readFileSync(path, "utf8") === text) return;
	writeFileSync(path, text);
};

/** The date a `meta.json` was first built, which a rebuild keeps. */
const retrievedDate = (path: string) =>
	existsSync(path)
		? (readJsonSync(path) as { retrieved: string }).retrieved
		: new Date().toISOString().slice(0, 10);

export const buildCeremonialCounties = (root: string) => {
	const counties = readCounties(root);
	const districts = readDistricts(root);
	const placed = districts.map((district) => {
		const assignment = assignAuthority(district.geometry, counties);
		if (!assignment)
			throw new Error(
				`${district.properties.LAD25CD} lies in no ceremonial county`,
			);
		return { district, assignment };
	});

	const countryOf = (code: string) => code[0] as "E" | "W";
	const names = [
		...new Map(
			placed.map(({ district, assignment }) => [
				assignment.county,
				countryOf(String(district.properties.LAD25CD)),
			]),
		),
	];
	const codes = new Map<string, string>();
	for (const country of ["E", "W"] as const) {
		names
			.filter(([, of]) => of === country)
			.map(([county]) => county)
			.sort((left, right) =>
				(NAMES[left] ?? left).localeCompare(NAMES[right] ?? right),
			)
			.forEach((county, index) =>
				codes.set(
					county,
					`${ENTITY[country]}${String(index + 1).padStart(6, "0")}`,
				),
			);
	}

	const shapes = topology({
		districts: {
			type: "FeatureCollection",
			features: districts,
		} as never,
	}) as TopoJSON.Topology<{
		districts: TopoJSON.GeometryCollection;
	}>;
	const byCode = new Map(
		shapes.objects.districts.geometries.map((geometry, index) => [
			String(districts[index]!.properties.LAD25CD),
			geometry,
		]),
	);
	const features = [...codes]
		.sort(([, left], [, right]) => left.localeCompare(right))
		.map(([county, code]) => {
			const members = placed
				.filter(({ assignment }) => assignment.county === county)
				.map(({ district }) => String(district.properties.LAD25CD));
			const geometry = merge(
				shapes,
				members.map((member) => byCode.get(member)!) as never,
			);
			return {
				type: "Feature",
				properties: {
					CCTY25CD: code,
					CCTY25NM: NAMES[county] ?? county,
				},
				geometry: {
					type: geometry.type,
					coordinates: round(geometry.coordinates),
				},
			};
		});

	const boundaryDirectory = join(
		root,
		"data/source/boundaries/ceremonial-county",
		RELEASE,
	);
	mkdirSync(boundaryDirectory, { recursive: true });
	writeJson(join(boundaryDirectory, FILE), {
		type: "FeatureCollection",
		features,
	});
	writeJson(
		join(boundaryDirectory, "meta.json"),
		{
			id: RELEASE,
			kind: "boundary",
			title: "Ceremonial counties, December 2025 (England and Wales, generalised, clipped)",
			description:
				"The ceremonial counties of England and preserved counties of Wales, such as Greater Manchester or Kent, built from the December 2025 local authority districts. Each district lies in the Ordnance Survey Boundary-Line county holding most of its area, and a county is its districts dissolved, so it follows their generalised lines. Codes are assigned by the Atlas, as these counties have no GSS codes.",
			publisher: "UK Data Atlas",
			sourceUrl:
				"https://www.ordnancesurvey.co.uk/products/boundary-line",
			licence,
			retrieved: retrievedDate(join(boundaryDirectory, "meta.json")),
			temporalCoverage: "2025",
			spatialCoverage: {
				geography: "ceremonialCounty",
				vintage: 2025,
				countries: ["GB-ENG", "GB-WLS"],
			},
			files: [
				{
					path: FILE,
					role: "source",
					note: `Derived by pipeline/src/sources/build-ceremonial-counties.ts from local-authority/${LAD_RELEASE} and Ordnance Survey Boundary-Line ceremonial counties (contains OS data © Crown copyright and database right). ${features.length} features in WGS84.`,
				},
			],
		},
		"\t",
	);

	const lookupDirectory = join(
		root,
		"data/source/core/lookups/local-authority-to-ceremonial-county",
		LOOKUP_RELEASE,
	);
	mkdirSync(lookupDirectory, { recursive: true });
	const rows = placed
		.map(({ district, assignment }) => ({
			type: "Feature",
			geometry: null,
			properties: {
				LAD25CD: district.properties.LAD25CD,
				LAD25NM: district.properties.LAD25NM,
				LAD25NMW: district.properties.LAD25NMW ?? null,
				CCTY25CD: codes.get(assignment.county),
				CCTY25NM: NAMES[assignment.county] ?? assignment.county,
				SHARE: Math.round(assignment.share * 1000) / 1000,
			},
		}))
		.sort((left, right) =>
			String(left.properties.LAD25CD).localeCompare(
				String(right.properties.LAD25CD),
			),
		);
	writeJson(join(lookupDirectory, LOOKUP_FILE), {
		type: "FeatureCollection",
		features: rows,
	});
	writeJson(
		join(lookupDirectory, "meta.json"),
		{
			id: LOOKUP_RELEASE,
			kind: "lookup",
			title: "Local authority district to ceremonial county, December 2025 (England and Wales)",
			description:
				"Each December 2025 local authority district of England and Wales, with the ceremonial county holding most of its area in Ordnance Survey Boundary-Line, sampled on a grid. SHARE is the share of the district's sampled area in that county.",
			publisher: "UK Data Atlas",
			sourceUrl:
				"https://www.ordnancesurvey.co.uk/products/boundary-line",
			retrieved: retrievedDate(join(lookupDirectory, "meta.json")),
			temporalCoverage: "2025-12",
			licence,
			files: [
				{
					path: LOOKUP_FILE,
					role: "source",
					note: `Derived by pipeline/src/sources/build-ceremonial-counties.ts, ${rows.length} rows in district code order.`,
				},
			],
		},
		"\t",
	);
	// The map filters counties to a named location by its member districts,
	// so the client keeps the same district to county lookup in the repo.
	writeJson(
		join(root, "lib/data/boundaries/localAuthorityCeremonialCounty.json"),
		Object.fromEntries(
			rows.map(({ properties }) => [
				properties.LAD25CD,
				properties.CCTY25CD,
			]),
		),
		"\t",
	);
	const split = placed.filter(({ assignment }) => assignment.share < 0.97);
	return { counties: features.length, districts: rows.length, split };
};

if (isMainModule(import.meta.url)) {
	const { counties, districts, split } = buildCeremonialCounties(
		resolve(import.meta.dirname, "../../.."),
	);
	buildLog.info(
		`${counties} ceremonial counties from ${districts} districts`,
	);
	for (const { district, assignment } of split)
		buildLog.info(
			`  ${district.properties.LAD25NM}: ${Math.round(assignment.share * 100)}% ${assignment.county}`,
		);
}
