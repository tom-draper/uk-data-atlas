import { stage } from "./stage.mjs";
import { areaInventoryInputs, websiteDatasetInputs } from "./inputs.mjs";

const chartRegistryFiles = [
	"lib/datasets/generated.ts",
	"lib/datasets/generatedCharts.tsx",
];

export const websiteStages = [
	// The properties served beside each release: names from the area
	// inventory, area and extent from the geometry store, so the website and
	// the API describe each area from the same sources. Only a parent code is
	// read from the publisher's file, which the inventory does not keep.
	stage(
		"boundary-properties",
		["area-inventory", "geometry-store"],
		["pipeline/src/stages/build-boundary-properties.ts"],
		{
			writes: ["data/build/boundary-properties"],
			outputs: ["data/build/boundary-properties"],
			rawInputs: areaInventoryInputs,
		},
	),
	// Links each release's map resource archive, so it follows map-resource,
	// and checks the archive's areas against the geometry store and inventory.
	stage(
		"boundary-tiles",
		[
			"boundary-properties",
			"map-resource",
			"geometry-store",
			"area-inventory",
		],
		["pipeline/src/stages/compile-boundary-tiles.ts"],
		{
			writes: ["data/build/boundaries"],
			outputs: ["data/build/boundaries"],
			rawInputs: [],
		},
	),
	// Publishes the map resources and properties for the website to serve.
	stage(
		"website-tiles",
		["boundary-tiles"],
		["scripts/link-boundary-tiles.mts"],
		{
			writes: ["public/data/boundaries"],
			outputs: ["public/data/boundaries"],
			rawInputs: [],
			codeInputs: ["packages/areas/src/boundaryResources.ts"],
		},
	),
	// The website's pages and lookups, in a file of their own. Nothing in the
	// API's release (`atlas.sqlite`) is built from it, so the API stages do not
	// wait for it, and changing it does not invalidate them. Its lineage lookup
	// is derived from the release's change events, so it follows the assembly.
	stage(
		"website-lookups",
		["assemble-atlas", "atlas-lookups", "atlas-pages"],
		["pipeline/src/stages/build-atlas-assets.ts"],
		{
			writes: ["data/build/website-assets.sqlite"],
			rawInputs: [],
			requiredOutputs: ["data/build/website-assets.sqlite"],
		},
	),
	stage(
		"website-datasets",
		[
			"datasets",
			"atlas-sqlite",
			"dataset-cache",
			"assemble-atlas",
			"website-tiles",
			"website-lookups",
			"api-datasets",
			"boundary-properties",
		],
		[
			"--import",
			"tsx",
			"--max-old-space-size=3072",
			"pipeline/src/stages/compile-website-data.ts",
		],
		{
			writes: [
				"public/data/datasets",
				"data/build/website-build-manifest.json",
			],
			outputs: [
				"public/data/datasets",
				"data/build/website-build-manifest.json",
			],
			rawInputs: websiteDatasetInputs,
			// Its manifest records this, so the stage reruns whenever it changes.
			precompilerFingerprint: true,
			keyedOnSource: true,
			dependencyOutputs: {
				datasets: ["data/build/datasets/dataset-fingerprints.json"],
			},
			codeInputs: [
				"package.json",
				"packages/geography",
				"packages/geometry/package.json",
				"packages/geometry/src/tiles",
				"pipeline/src/precompile",
				"packages/atlas-db/src/buildTiming.ts",
				"pipeline/src/stages/compile-boundary-tiles.ts",
				"pipeline/src/lib/args.ts",
				"pipeline/src/lib/syncWorkerSupervisor.ts",
				"pipeline/src/storage/areaLocationWorker.ts",
				"scripts/generate-dataset-registry.ts",
			],
		},
	),
	// The ward and LSOA properties split by region, placed through the
	// gazetteer the dataset stage writes and the ward and LSOA lookups.
	stage(
		"website-boundary-regions",
		["website-tiles", "website-lookups", "website-datasets"],
		["--import", "tsx", "pipeline/src/stages/compile-boundary-regions.ts"],
		{
			writes: ["public/data/boundary-regions"],
			outputs: ["public/data/boundary-regions"],
			rawInputs: [],
		},
	),
	stage(
		"website-registry",
		["website-datasets"],
		["--import", "tsx", "scripts/generate-dataset-registry.ts"],
		{
			exclusive: true,
			rawInputs: [],
			requiredOutputs: chartRegistryFiles,
			// The chart and catalogue definitions are imported by path.
			codeInputs: [
				"lib",
				"packages/datasets",
				".prettierrc",
				"package.json",
			],
		},
	),
];
