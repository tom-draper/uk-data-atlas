import { readAtlasPage } from "@/lib/data/atlasPages";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	API_ONLY_GEOGRAPHIES,
	BOUNDARY_CATALOG,
	BOUNDARY_TYPES,
	type BoundaryType,
} from "@/lib/data/boundaries/catalog";
import { propertiesAsset } from "@uk-data-atlas/datasets";
import { sourceMetadataCorrections } from "@uk-data-atlas/catalogue";
import {
	compiledGeometryFile,
	readGeometrySourceLookup,
	readGeometryStore,
} from "@uk-data-atlas/geometry";
import { geometryBounds, unpackGeometry } from "@uk-data-atlas/geography";

const ARTIFACTS = join(process.cwd(), "data/build/artifacts");

/** The properties sidecar the website serves beside a release's tiles. */
const sidecarPath = (asset: string) =>
	join(
		process.cwd(),
		"data/build/boundary-properties",
		propertiesAsset(asset.split("?")[0]!.replace(/^\/data\//, "")),
	);

const readSidecar = (asset: string): { features: Record<string, unknown>[] } =>
	JSON.parse(readFileSync(sidecarPath(asset), "utf8"));

const areaInventory: {
	releases: Array<{ geography: string; id: string; artifact?: string }>;
} = JSON.parse(readFileSync(join(ARTIFACTS, "area-inventory.json"), "utf8"));

const catalogued = BOUNDARY_TYPES.flatMap((type) =>
	BOUNDARY_CATALOG[type].releases.map((release) => ({ type, release })),
);

const identity = (geography: string, release: string) =>
	`${geography}/${release}`;

const toCamelCase = (value: string) =>
	value.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const sourceBoundaryReleases = readdirSync(
	join(process.cwd(), "data/source", "boundaries"),
	{ withFileTypes: true },
).flatMap((geography) =>
	geography.isDirectory()
		? readdirSync(
				join(
					process.cwd(),
					"data/source",
					"boundaries",
					geography.name,
				),
				{ withFileTypes: true },
			)
				.filter((release) => release.isDirectory())
				.filter(
					(release) =>
						!sourceMetadataCorrections[
							`boundaries/${geography.name}/${release.name}`
						],
				)
				.map((release) =>
					identity(toCamelCase(geography.name), release.name),
				)
		: [],
);

const docsCatalogue = await readAtlasPage<{
	releases: Array<{ geography: string; id: string }>;
	areaAvailability: Array<{
		geography: string;
		id: string;
		status: "available" | "not-compiled";
	}>;
}>("docs-catalogue");

const apiAreaInventory = { releases: docsCatalogue.areaAvailability };

describe("boundary releases", () => {
	it("makes every source release explicitly held or available from both products", () => {
		const website = new Map(
			catalogued.map(({ type, release }) => [
				identity(type, release.id),
				release,
			]),
		);
		const apiRegistry = new Set(
			docsCatalogue.releases.map((release) =>
				identity(release.geography, release.id),
			),
		);
		const apiAreas = new Map(
			apiAreaInventory.releases.map((release) => [
				identity(release.geography, release.id),
				release,
			]),
		);

		const apiOnly = new Set(
			Object.values(API_ONLY_GEOGRAPHIES).map(
				({ geography }) => geography,
			),
		);
		const mapped = sourceBoundaryReleases.filter(
			(source) => !apiOnly.has(source.split("/")[0]!),
		);
		expect([...website.keys()].sort()).toEqual([...mapped].sort());
		// A planned release is declared from its order, and the postcode releases
		// are built from ONSPD records, so none has a boundary source.
		expect(
			[...apiRegistry]
				.filter((release) => !sourceBoundaryReleases.includes(release))
				.sort(),
		).toEqual([
			"localAuthority/2027-04-en-planned",
			"postcodeDistrict/2026-08-gb-onspd",
			"postcodeSector/2026-08-gb-onspd",
		]);
		expect(
			sourceBoundaryReleases.filter(
				(release) => !apiRegistry.has(release),
			),
		).toEqual([]);

		for (const source of sourceBoundaryReleases) {
			if (apiOnly.has(source.split("/")[0]!)) {
				expect(
					apiAreas.get(source)?.status,
					`${source} is API-only but not API-available`,
				).toBe("available");
				continue;
			}
			const release = website.get(source)!;
			const area = apiAreas.get(source);
			if (!release.asset) {
				expect(
					release.holdReason,
					`${source} is held without a reason`,
				).toBeTruthy();
				continue;
			}
			expect(
				release.holdReason,
				`${source} is both held and served`,
			).toBeUndefined();
			expect(existsSync(sidecarPath(release.asset)), source).toBe(true);
			expect(area?.status, `${source} is not API-available`).toBe(
				"available",
			);
		}
	});

	it("names every asset after the release that owns it", () => {
		for (const { type, release } of catalogued) {
			if (!release.asset) continue;
			expect(
				release.asset,
				`${type}/${release.id} is served from another release's folder`,
			).toContain(`/${release.id}/boundaries.pmtiles`);
			expect(existsSync(sidecarPath(release.asset))).toBe(true);
		}
	});

	// The Dec 2020 ward and Dec 2015 constituency assets were once compiled
	// with every property stripped, because the geography's shared key list
	// never mentioned WD20CD and spelled pcon15cd in the wrong case. Each
	// release now declares its own keys, and this checks them against what is
	// served rather than against the list they came from.
	it("serves features carrying the code and name each release declares", () => {
		for (const { type, release } of catalogued) {
			if (!release.asset) continue;
			const where = `${type}/${release.id}`;
			const { features } = readSidecar(release.asset);
			expect(features.length, where).toBeGreaterThan(0);
			const properties = features[0]!;
			expect(properties, where).toHaveProperty(release.codeKey);
			expect(properties, where).toHaveProperty(release.nameKey);
			if (release.parentCodeKey) {
				expect(properties, where).toHaveProperty(release.parentCodeKey);
			}
		}
	});

	// The catalogue and the boundary registry each name a release's code and
	// name columns. The area inventory picks them from the registry, so the
	// two must agree or the website and the API read different columns.
	it("reads the columns the area inventory reads", () => {
		for (const { type, release } of catalogued) {
			if (!release.asset) continue;
			const where = `${type}/${release.id}`;
			const entry = areaInventory.releases.find(
				(candidate) =>
					candidate.geography === type && candidate.id === release.id,
			);
			expect(
				entry?.artifact,
				`${where} has no inventory areas`,
			).toBeTruthy();
			const { codeProperty, nameProperty } = JSON.parse(
				readFileSync(join(ARTIFACTS, entry!.artifact!), "utf8"),
			);
			expect([codeProperty, nameProperty], where).toEqual([
				release.codeKey,
				release.nameKey,
			]);
		}
	});

	it("keeps each geography's code and name keys paired", () => {
		for (const type of BOUNDARY_TYPES) {
			const { code, name } = BOUNDARY_CATALOG[type].properties;
			expect(name, type).toHaveLength(code.length);
		}
	});

	it("orders releases newest first", () => {
		for (const type of BOUNDARY_TYPES) {
			const dates = BOUNDARY_CATALOG[type].releases.map(
				(release) => release.year * 100 + (release.month ?? 0),
			);
			expect(
				[...dates].sort((a, b) => b - a),
				type,
			).toEqual(dates);
		}
	});

	// Two releases can share a year - May and December 2023 wards, May and
	// December 2025 - so which one the year serves is pinned in the catalogue
	// rather than left to whichever happens to sort first.
	it("serves a contested year from the release pinned to it", () => {
		const pinned: [string, number, string][] = [
			["ward", 2025, "2025-05-uk-bgc-v2"],
			["ward", 2023, "2023-12-uk-bgc"],
			["lsoa", 2011, "2011-12-ew-bgc-v3"],
			["dataZone", 2011, "2011-12-sc-bfc"],
		];
		for (const [type, year, id] of pinned) {
			const { vintages } = BOUNDARY_CATALOG[type as BoundaryType];
			expect(vintages[year], `${type} ${year}`).toContain(`/${id}/`);
		}
	});

	it("aliases only years onto releases that exist and are served", () => {
		for (const type of BOUNDARY_TYPES) {
			const { releases, vintages } = BOUNDARY_CATALOG[type];
			const served = new Set(releases.flatMap((r) => r.asset ?? []));
			for (const asset of Object.values(vintages)) {
				expect(served, type).toContain(asset);
			}
		}
	});
});

describe("Northern Ireland in British National Grid releases", () => {
	// Belfast's outline did not change between December 2022 and May 2023.
	// The December release is British National Grid and carries the ONS's
	// Northern Ireland offset; the May release is WGS84 and does not. Stored,
	// the two must agree, where uncorrected they sat about 65 m apart. The two
	// releases are generalised separately, so agreement means well inside the
	// offset, not exact.
	const sources = readGeometrySourceLookup(process.cwd());
	const extent = (id: string) => {
		const store = readGeometryStore(
			join(
				ARTIFACTS,
				"geometry-store",
				compiledGeometryFile("localAuthority", id),
			),
			sources.get(`localAuthority/${id}`)!,
		)!;
		try {
			return geometryBounds(unpackGeometry(store.get("N09000003")!))!;
		} finally {
			store.close();
		}
	};

	it("draws Belfast where the WGS84 release does", () => {
		const corrected = extent("2022-12-uk-bgc-v2");
		const reference = extent("2023-05-uk-bgc-v2");
		const metresPerDegree = [
			111320 * Math.cos((54.6 * Math.PI) / 180),
			110574,
		];
		corrected.forEach((value, index) => {
			const metres =
				Math.abs(value - reference[index]!) *
				metresPerDegree[index % 2]!;
			expect(metres, `extent edge ${index}`).toBeLessThan(15);
		});
	});
});
