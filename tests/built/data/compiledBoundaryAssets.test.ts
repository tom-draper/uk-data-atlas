import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOUNDARY_CATALOG } from "@/lib/data/boundaries/catalog";
import { propertiesAsset } from "@uk-data-atlas/datasets";
import { getProp } from "@uk-data-atlas/datasets";
import { parseMatchIndexLevel } from "@uk-data-atlas/datasets";
import type { GazetteerCore } from "@uk-data-atlas/datasets";
import { readAtlasLookup } from "@/scripts/atlas-lookups";

/** The properties sidecar the website serves beside a release's tiles. */
const sidecar = (asset: string): { features: Record<string, unknown>[] } =>
	JSON.parse(
		readFileSync(
			join(
				process.cwd(),
				"data/build/boundary-properties",
				propertiesAsset(asset.split("?")[0]!.replace(/^\/data\//, "")),
			),
			"utf8",
		),
	);

const WARD_VINTAGES = Object.keys(BOUNDARY_CATALOG.ward.vintages).map(Number);

describe("served ward boundaries", () => {
	it("covers every ward vintage the catalogue serves", () => {
		expect(WARD_VINTAGES.length).toBeGreaterThanOrEqual(9);
	});

	it("serves ward codes for every ward vintage", () => {
		for (const year of WARD_VINTAGES) {
			const path =
				BOUNDARY_CATALOG.ward.vintages[
					year as keyof typeof BOUNDARY_CATALOG.ward.vintages
				];
			expect(path).toMatch(/\.pmtiles$/);

			const { features } = sidecar(path);
			expect(features.length).toBeGreaterThan(1_000);
			const first = features[0]!;
			expect(
				getProp(first, BOUNDARY_CATALOG.ward.properties.code),
			).toMatch(/^[EW]05/);
		}
	});
});

describe("every served boundary release", () => {
	const releases = Object.entries(BOUNDARY_CATALOG).flatMap(
		([type, family]) =>
			family.releases.flatMap((release) =>
				release.asset
					? [
							{
								label: `${type}/${release.id}`,
								asset: release.asset,
								codeKey: release.codeKey,
							},
						]
					: [],
			),
	);

	// The map keys hover state by a feature id numbered from the sorted codes
	// in the sidecar, so a code listed twice shifts every id after it and
	// hovers the wrong area.
	it.each(releases)(
		"lists each area of $label once",
		({ asset, codeKey }) => {
			const codes = sidecar(asset).features.map(
				(feature) => feature[codeKey],
			);
			expect(codes.filter((code) => typeof code !== "string")).toEqual(
				[],
			);
			expect(new Set(codes).size).toBe(codes.length);
		},
	);
});

describe("upload match index", () => {
	it("matches against every boundary release the catalogue serves", () => {
		const index = JSON.parse(
			readFileSync(
				join(
					process.cwd(),
					"public",
					"data",
					"datasets",
					"gazetteer.matchindex.json",
				),
				"utf8",
			),
		) as Record<string, unknown>;

		for (const [boundaryType, definition] of Object.entries(
			BOUNDARY_CATALOG,
		)) {
			const level = parseMatchIndexLevel(index[boundaryType] ?? {});
			expect(
				Object.keys(level).map(Number).sort(),
				`${boundaryType} vintages; rerun pnpm data:build`,
			).toEqual(Object.keys(definition.vintages).map(Number).sort());
		}
	});
});

describe("upload match index parents", () => {
	it("knows the council of every ward and parish behind a shared name", () => {
		const index = JSON.parse(
			readFileSync(
				join(
					process.cwd(),
					"public",
					"data",
					"datasets",
					"gazetteer.matchindex.json",
				),
				"utf8",
			),
		) as Record<string, unknown>;
		for (const boundaryType of ["ward", "parish"]) {
			const level = parseMatchIndexLevel(index[boundaryType]);
			for (const [year, { names, parents }] of Object.entries(level)) {
				const orphans = Object.values(names)
					.filter((codes) => codes.length > 1)
					.flat()
					.filter((code) => !parents?.[code]?.length);
				expect(orphans, `${boundaryType} ${year}`).toEqual([]);
			}
		}
	});
});

describe("constituency to local authority crosswalk", () => {
	const overlaps = JSON.parse(
		readAtlasLookup(process.cwd(), "constituency-lad-overlaps.json"),
	) as {
		targetLocalAuthorityRelease: string;
		releases: Record<string, unknown>;
	};
	const rerun =
		"rebuild the API, then run pnpm data:build --only website-lookups";

	it("has a table for every constituency release the catalogue serves", () => {
		const { releases, vintages } = BOUNDARY_CATALOG.constituency;
		const served = new Set(
			Object.values(vintages).map(
				(asset) =>
					releases.find((release) => release.asset === asset)?.id,
			),
		);
		expect(
			Object.keys(overlaps.releases).sort(),
			`constituency releases; ${rerun}`,
		).toEqual([...served].sort());
	});

	it("targets the local authority release the catalogue serves", () => {
		const { releases, vintages } = BOUNDARY_CATALOG.localAuthority;
		const target = releases.find(
			(release) => release.asset === vintages[2025],
		)?.id;
		expect(
			overlaps.targetLocalAuthorityRelease,
			`target LAD release; ${rerun}`,
		).toBe(target);
	});
});

describe("gazetteer core", () => {
	const core = JSON.parse(
		readFileSync(
			join(
				process.cwd(),
				"public",
				"data",
				"datasets",
				"gazetteer.core.json",
			),
			"utf8",
		),
	) as GazetteerCore;

	// Named locations keep superseded council codes for older ward releases;
	// the core holds every LAD release with GSS codes, so each must resolve.
	it("holds every named location's members", () => {
		const missing = Object.entries(core.namedLocations).flatMap(
			([name, { memberCodes }]) =>
				memberCodes
					.filter((code) => !core.byCode[code])
					.map((code) => `${name}: ${code}`),
		);
		expect(missing).toEqual([]);
	});
});
