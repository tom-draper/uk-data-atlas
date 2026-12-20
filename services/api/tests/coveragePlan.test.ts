import assert from "node:assert/strict";
import { test } from "vitest";
import { createAreaLookup } from "@uk-data-atlas/areas";
import { coveragePlanEvidence } from "../../../pipeline/src/evidence/measureReports";
import { coveragePlan } from "@uk-data-atlas/catalogue/node";
import {
	measureSeriesSourceKey,
	registerSeriesObservations,
} from "@uk-data-atlas/measures";
import type {
	CrosswalkInventory,
	PropertyCrosswalkArtifact,
} from "@uk-data-atlas/relationships";
import {
	containmentCrosswalk,
	dataCatalog,
	measureCompatibilityInventory,
	measureObservations,
	populationLocalAuthorityObservations,
	populationObservations,
	registry,
	testContext,
} from "./contextFixtures";

// The ward population source holds one English and one Welsh ward. The
// release it is published on adds a Scottish ward no source reaches, which is
// the shape of the real gap: ward population covers England and Wales only.
const areaLookup = createAreaLookup([
	{
		schemaVersion: 1,
		contentHash: "sha256:wards",
		geography: "ward",
		boundaryRelease: "2023-05-uk-bgc",
		codeProperty: "WD23CD",
		nameProperty: "WD23NM",
		areas: [
			{ code: "E05000001", name: "English ward" },
			{ code: "W05000001", name: "Welsh ward" },
			{ code: "S13000001", name: "Scottish ward" },
		],
	},
	{
		schemaVersion: 1,
		contentHash: "sha256:districts",
		geography: "localAuthority",
		boundaryRelease: "2023-a",
		codeProperty: "LAD23CD",
		nameProperty: "LAD23NM",
		areas: [
			{ code: "E07000001", name: "English district" },
			{ code: "W06000001", name: "Welsh district" },
		],
	},
]);

// One crosswalk carries both published wards onto a district release.
const crosswalk: PropertyCrosswalkArtifact = {
	...containmentCrosswalk,
	id: "wards-to-lad-a",
	contentHash: "sha256:wards-to-lad-a",
	from: { geography: "ward", boundaryRelease: "2023-05-uk-bgc" },
	to: { geography: "localAuthority", boundaryRelease: "2023-a" },
	records: [
		["E05000001", "E07000001"],
		["W05000001", "W06000001"],
	].map(([source, target]) => ({
		source: { code: source!, labels: [source!] },
		targets: [{ code: target!, labels: [target!] }],
	})),
};

const tiedCrosswalk = {
	...crosswalk,
	id: "alphabetically-first",
	contentHash: "sha256:alphabetically-first",
};

const population = dataCatalog.measures.find(
	(measure) => measure.id === "population",
)!;
const observations = [
	populationObservations,
	populationLocalAuthorityObservations,
	...measureObservations,
];
registerSeriesObservations(
	observations,
	new Map([
		[
			measureSeriesSourceKey(population.series!, population.sources[0]!),
			populationObservations,
		],
		[
			measureSeriesSourceKey(population.series!, population.sources[1]!),
			populationLocalAuthorityObservations,
		],
	]),
);

const context = testContext({
	boundaryRegistry: registry,
	areaLookup,
	dataCatalog,
	measureCompatibilityInventory,
	measureObservations: observations,
	crosswalkLookup: new Map([
		[crosswalk.id, crosswalk],
		[tiedCrosswalk.id, tiedCrosswalk],
	]),
	crosswalkInventory: {
		schemaVersion: 1,
		contentHash: "sha256:crosswalks",
		crosswalks: [crosswalk, tiedCrosswalk].map((artifact) => ({
			id: artifact.id,
			from: artifact.from,
			to: artifact.to,
			method: artifact.method,
			quality: artifact.quality,
			weighting: artifact.weighting,
			recordCount: artifact.records.length,
			artifact: `crosswalks/${artifact.id}.json`,
			contentHash: artifact.contentHash,
		})),
	} satisfies CrosswalkInventory,
});

test("answers each country on its own, and names the one with no source", () => {
	const plan = coveragePlan(context, population, {
		geography: "ward",
		boundaryRelease: "2023-05-uk-bgc",
	})!;
	assert.deepEqual(
		plan.countries.map(
			({ country, areaCount, coveredAreaCount, status }) => ({
				country,
				areaCount,
				coveredAreaCount,
				status,
			}),
		),
		[
			{
				country: "GB-ENG",
				areaCount: 1,
				coveredAreaCount: 1,
				status: "source-exact",
			},
			{
				country: "GB-SCT",
				areaCount: 1,
				coveredAreaCount: 0,
				status: "missing",
			},
			{
				country: "GB-WLS",
				areaCount: 1,
				coveredAreaCount: 1,
				status: "source-exact",
			},
		],
	);
	assert.deepEqual(plan.summary, {
		areaCount: 3,
		coveredAreaCount: 2,
		countriesServed: ["GB-ENG", "GB-WLS"],
		countriesMissing: ["GB-SCT"],
		unattributedAreaCount: 0,
	});
	// The measure is published for Scotland on another geography, so the plan
	// says what is missing is the route onto this release, not the data.
	assert.match(
		plan.countries[1]!.reason,
		/covers GB-SCT on localAuthority 2023, but no published crosswalk converts that onto ward\/2023-05-uk-bgc/,
	);
});

test("credits a country to the conversion that reaches it", () => {
	const plan = coveragePlan(context, population, {
		geography: "localAuthority",
		boundaryRelease: "2023-a",
	})!;
	assert.deepEqual(
		plan.countries.map(({ country, status, coveredAreaCount }) => ({
			country,
			status,
			coveredAreaCount,
		})),
		[
			{ country: "GB-ENG", status: "converted", coveredAreaCount: 1 },
			{ country: "GB-WLS", status: "converted", coveredAreaCount: 1 },
		],
	);
	assert.equal(plan.countries[0]!.conversion?.crosswalk.id, "wards-to-lad-a");
	assert.equal(plan.countries[0]!.conversion?.method, "exact");
});

test("counts partial coverage from code-only lookup and preserves conversion ties", () => {
	const target = { geography: "localAuthority", boundaryRelease: "2023-a" };
	const codes = new Set(["E07000001", "E07000002", "W06000001"]);
	const plan = coveragePlan(context, population, target, () => codes)!;
	assert.equal(plan.summary.areaCount, 3);
	assert.equal(plan.summary.coveredAreaCount, 2);
	assert.deepEqual(
		plan.countries.map(
			({ country, status, areaCount, coveredAreaCount, conversion }) => [
				country,
				status,
				areaCount,
				coveredAreaCount,
				conversion?.crosswalk.id,
			],
		),
		[
			["GB-ENG", "partial", 2, 1, crosswalk.id],
			["GB-WLS", "converted", 1, 1, crosswalk.id],
		],
	);
});

test("has no plan for a release it holds no areas for", () => {
	assert.equal(
		coveragePlan(context, population, {
			geography: "ward",
			boundaryRelease: "1998-12-uk",
		}),
		undefined,
	);
});

test("builds coverage evidence and retains missing-release details", () => {
	const target = { geography: "ward", boundaryRelease: "2023-05-uk-bgc" };
	assert.deepEqual(coveragePlanEvidence(context, population, target), {
		status: 200,
		data: coveragePlan(context, population, target),
	});
	const missing = coveragePlanEvidence(context, population, {
		geography: "ward",
		boundaryRelease: "missing",
	});
	assert.equal(missing.status, 404);
	assert.equal(missing.data.title, "Not Found");
});

test("groups a release's areas by country once, however many plans use it", () => {
	const target = { geography: "ward", boundaryRelease: "2023-05-uk-bgc" };
	const areas = context.geographyResolver.releaseAreas(
		target.geography,
		target.boundaryRelease,
	)!;
	const listAreas = areas.keys.bind(areas);
	let listings = 0;
	areas.keys = () => {
		listings += 1;
		return listAreas();
	};
	try {
		const first = coveragePlan(context, population, target)!;
		const other = dataCatalog.measures.find(
			(measure) => measure.id !== population.id,
		)!;
		const second = coveragePlan(context, other, target)!;
		const again = coveragePlan(context, population, target)!;
		// Another test may already have grouped this release; three plans must
		// not have grouped it three times.
		assert.ok(listings <= 1, `${listings} listings`);
		// Sharing the grouping carries nothing from one plan into the next.
		assert.deepEqual(again, first);
		assert.equal(second.measure.id, other.id);
		assert.equal(second.summary.areaCount, 3);
	} finally {
		areas.keys = listAreas;
	}
});
