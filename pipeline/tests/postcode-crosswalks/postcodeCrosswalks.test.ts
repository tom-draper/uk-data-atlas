import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { NONE, SEVERAL } from "@uk-data-atlas/geography";
import { postcodeMembership } from "../../src/postcode-crosswalks/membership.ts";
import {
	postcodeAreaCrosswalkOnBasis,
	type PostcodeAreaCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import { postcodeOverlapRecords } from "../../src/postcode-crosswalks/buildPostcodeCrosswalks.ts";

test("snapshot membership follows qualifying postcode atoms and leaves centroid atoms unnamed", async () => {
	const root = mkdtempSync(join(tmpdir(), "postcode-crosswalk-"));
	try {
		const edition = join(root, "data/source/postcodes/onspd/2026-08-uk");
		mkdirSync(edition, { recursive: true });
		writeFileSync(join(edition, "meta.json"), "{}");
		writeFileSync(
			join(edition, "onspd-permitted.csv.gz"),
			gzipSync(
				"pcds,doterm,usrtypind,east1m,north1m\n" +
					"SW1A 1ZZ,,0,1,1\nSW1A 1ZY,202607,0,1,1\n" +
					"SW1A 1ZX,,1,1,1\nSW1A 1ZW,,0,,\nSW1A 2ZZ,,0,1,1\n",
			),
		);
		writeFileSync(
			join(edition, "onspd-output-areas.csv.gz"),
			gzipSync(
				"pcds,oa21cd\nSW1A 1ZZ,E1\nSW1A 1ZY,E1\nSW1A 1ZX,E1\nSW1A 1ZW,E1\nSW1A 2ZZ,E1\n",
			),
		);
		const { memberships } = await postcodeMembership(root, {
			count: 3,
			postcodes: 2,
		});
		expect(
			memberships.map(({ geography, codes, placement }) => [
				geography,
				codes,
				[...placement!.area],
			]),
		).toEqual([
			["postcodeDistrict", ["SW1A"], [0, 0, NONE]],
			["postcodeSector", ["SW1A 1", "SW1A 2"], [0, 1, NONE]],
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test.each(["SW1A", "SW1A 1"])(
	"%s weighs each basis over its placed overlap and serves each basis in its old shape",
	(code) => {
		const records = postcodeOverlapRecords(
			{
				postcodes: Float64Array.of(1, 1, 1, 1, 1, 1, 0),
				population: Float64Array.of(10, 30, 40, 60, 0, 0, 10),
				households: new Float64Array(7),
				dwellings: new Float64Array(7),
				addresses: new Float64Array(7),
			},
			{
				codes: [code, "SW1A 2"],
				area: Int32Array.of(0, 0, 0, 0, 0, 1, NONE),
			},
			{
				codes: ["target-a", "target-b", "target-c"],
				area: Int32Array.of(0, 1, NONE, SEVERAL, 2, 0, 0),
			},
			(target) => [target],
		);
		expect(
			records.map(({ source, targets }) => [
				source,
				targets.map(({ code, bases }) => [code, Object.keys(bases)]),
			]),
		).toEqual([
			[
				{ code, labels: [code], population: 140 },
				[
					["target-a", ["postcodes", "population"]],
					["target-b", ["postcodes", "population"]],
					["target-c", ["postcodes"]],
				],
			],
			[
				{ code: "SW1A 2", labels: ["SW1A 2"], population: 0 },
				[["target-a", ["postcodes"]]],
			],
		]);
		const crosswalk = {
			id: "postcode-test",
			weighting: {
				status: "provided",
				bases: ["postcodes", "population"],
				normalisation: "per-source",
				postcodeVintage: "2026-08",
			},
			validation: { splitSourceCount: 1 },
			records,
		} as unknown as PostcodeAreaCrosswalkArtifact;
		const onBasis = (basis: "postcodes" | "population") =>
			postcodeAreaCrosswalkOnBasis(crosswalk, basis).records;
		const [count, zeroPopulation] = onBasis("postcodes");
		const [population] = onBasis("population");
		expect(count!.targets.map(({ weight }) => weight)).toEqual([
			1 / 3,
			1 / 3,
			1 / 3,
		]);
		expect(count!.source.coverage).toBeCloseTo(3 / 5, 15);
		expect(count!.source.population).toBeUndefined();
		expect(zeroPopulation!.targets[0]!.weight).toBe(1);
		expect(population!.targets.map(({ weight }) => weight)).toEqual([
			1 / 4,
			3 / 4,
		]);
		expect(population!.targets[1]!.population).toBe(30);
		expect(population!.source.coverage).toBeCloseTo(40 / 140, 15);
		expect(population!.targets[0]!.targetShare).toBe(1 / 2);
		expect(onBasis("population")).toHaveLength(1);
		expect(postcodeAreaCrosswalkOnBasis(crosswalk, "population").id).toBe(
			"postcode-test-by-population",
		);
		for (const basis of ["postcodes", "population"] as const) {
			for (const { targets } of onBasis(basis))
				expect(
					targets.reduce((sum, target) => sum + target.weight, 0),
				).toBeCloseTo(1, 12);
		}
	},
);
