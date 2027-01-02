import { resolveBoundaryMetadata } from "../boundaries/resolveBoundaryMetadata";
import { compareBoundaryMetadata } from "../boundaries/compareBoundaryMetadata";
import { boundaryFastifyRoutes } from "../boundaries/boundaryFastifyRoutes";
import { similarAreasFastifyRoutes } from "../areas/similarAreasFastifyRoutes";
import { similarAreasContract } from "../areas/similarAreasContract";
import { similarAreasMetadata } from "../areas/similarAreasMetadata";
import {
	boundaryReleaseDetail,
	resolveBoundary,
	compareBoundary,
	boundaryReleases,
	boundaries,
} from "../boundaries/boundaryContract";
import { boundaryReleaseMetadata } from "../boundaries/boundaryReleaseMetadata";
import { boundaryReleasesMetadata } from "../boundaries/boundaryReleasesMetadata";
import { boundariesMetadata } from "../boundaries/boundariesMetadata";
import { atlasAssetFastifyRoutes } from "../atlas/atlasAssetFastifyRoutes";
import {
	atlasLookupContract,
	atlasPageContract,
} from "../atlas/atlasAssetContracts";
import { atlasLookupMetadata } from "../atlas/atlasLookupMetadata";
import { atlasPageMetadata } from "../atlas/atlasPageMetadata";
import { coordinateContract } from "../coordinates/coordinateContract";
import { coordinateFastifyRoutes } from "../coordinates/coordinateFastifyRoutes";
import { coordinateMetadata } from "../coordinates/coordinateMetadata";
import { standingContract } from "../standing/standingContract";
import { standingFastifyRoutes } from "../standing/standingFastifyRoutes";
import { standingMetadata } from "../standing/standingMetadata";
import { translationContract } from "../crosswalks/translationContract";
import { translationFastifyRoutes } from "../crosswalks/translationFastifyRoutes";
import { translationMetadata } from "../crosswalks/translationMetadata";
import { attributionContract } from "../attribution/attributionContract";
import { attributionFastifyRoutes } from "../attribution/attributionFastifyRoutes";
import { attributionMetadata } from "../attribution/attributionMetadata";
import {
	analysisGeographiesContract,
	analysisPlanContract,
} from "../analysis/analysisContract";
import { analysisFastifyRoutes } from "../analysis/analysisFastifyRoutes";
import { analysisGeographiesMetadata } from "../analysis/analysisGeographiesMetadata";
import { analysisPlanMetadata } from "../analysis/analysisPlanMetadata";
import { relationshipsContract } from "../relationships/relationshipsContract";
import { relationshipsFastifyRoutes } from "../relationships/relationshipsFastifyRoutes";
import { relationshipsMetadata } from "../relationships/relationshipsMetadata";
import { releaseJoinFastifyRoutes } from "../boundaries/releaseJoinFastifyRoutes";
import { releaseJoinMetadata } from "../boundaries/releaseJoinMetadata";
import { bulkFastifyRoutes } from "../bulk/bulkFastifyRoutes";
import { exportDetailMetadata } from "../bulk/exportDetailMetadata";
import { exportsMetadata } from "../bulk/exportsMetadata";
import { lookupDetailMetadata } from "../bulk/lookupDetailMetadata";
import { lookupsMetadata } from "../bulk/lookupsMetadata";
import {
	terrainCatalogueContract,
	terrainPointContract,
	terrainProductContract,
} from "../terrain/terrainContract";
import { terrainFastifyRoutes } from "../terrain/terrainFastifyRoutes";
import { terrainMetadata } from "../terrain/terrainMetadata";
import { terrainPointMetadata } from "../terrain/terrainPointMetadata";
import { terrainProductMetadata } from "../terrain/terrainProductMetadata";
import {
	crosswalkDetailContract,
	crosswalkRecordsContract,
	crosswalksContract,
} from "../crosswalks/crosswalkContract";
import { crosswalkFastifyRoutes } from "../crosswalks/crosswalkFastifyRoutes";
import { crosswalkConvertMetadata } from "../crosswalks/crosswalkConvertMetadata";
import { crosswalkDetailMetadata } from "../crosswalks/crosswalkDetailMetadata";
import { crosswalkRecordsMetadata } from "../crosswalks/crosswalkRecordsMetadata";
import { crosswalksMetadata } from "../crosswalks/crosswalksMetadata";
import { placesContract, postcodeContract } from "../places/placeContract";
import { placeFastifyRoutes } from "../places/placeFastifyRoutes";
import { placesMetadata } from "../places/placesMetadata";
import { postcodeBatchMetadata } from "../places/postcodeBatchMetadata";
import { postcodeMetadata } from "../places/postcodeMetadata";
import {
	locationAlternativesContract,
	locationComparisonContract,
	locationContract,
	locationGeometryContract,
	locationMembersContract,
	locationParentsContract,
	locationsContract,
} from "../places/locationContract";
import { locationFastifyRoutes } from "../places/locationFastifyRoutes";
import { locationAlternativesMetadata } from "../places/locationAlternativesMetadata";
import { locationComparisonMetadata } from "../places/locationComparisonMetadata";
import { locationGeometryMetadata } from "../places/locationGeometryMetadata";
import { locationMembersMetadata } from "../places/locationMembersMetadata";
import { locationMetadata } from "../places/locationMetadata";
import { locationParentsMetadata } from "../places/locationParentsMetadata";
import { locationsMetadata } from "../places/locationsMetadata";
import { documentContract } from "../documents/documentContract";
import { documentFastifyRoutes } from "../documents/documentFastifyRoutes";
import { documentMetadata } from "../documents/documentMetadata";
import {
	areaContainsBatchContract,
	areaContainsContract,
	areaIntersectsContract,
	areaNearContract,
	areaValidateContract,
	areaValidatePostContract,
	areasContract,
} from "../areas/areaCollectionContract";
import { areaCollectionFastifyRoutes } from "../areas/areaCollectionFastifyRoutes";
import { areaChildrenGeometryMetadata } from "../areas/areaChildrenGeometryMetadata";
import { areaChildrenMetadata } from "../areas/areaChildrenMetadata";
import { areaGeometryMetadata } from "../areas/areaGeometryMetadata";
import { areaHistoryMetadata } from "../areas/areaHistoryMetadata";
import { areaMetadata } from "../areas/areaMetadata";
import { areaNeighboursMetadata } from "../areas/areaNeighboursMetadata";
import { areaOverlapMetadata } from "../areas/areaOverlapMetadata";
import { areaParentsMetadata } from "../areas/areaParentsMetadata";
import { areaRelationshipsMetadata } from "../areas/areaRelationshipsMetadata";
import {
	areaChildrenContract,
	areaChildrenGeometryContract,
	areaContract,
	areaGeometryContract,
	areaHistoryContract,
	areaNeighboursContract,
	areaOverlapContract,
	areaParentsContract,
	areaRelationshipsContract,
} from "../areas/areaDetailContract";
import { areaDetailFastifyRoutes } from "../areas/areaDetailFastifyRoutes";
import { areaContainsBatchMetadata } from "../areas/areaContainsBatchMetadata";
import { areaProfileMetadata } from "../areas/areaProfileMetadata";
import { areaContainsMetadata } from "../areas/areaContainsMetadata";
import { areaIntersectsMetadata } from "../areas/areaIntersectsMetadata";
import { areaNearMetadata } from "../areas/areaNearMetadata";
import { areaValidateMetadata } from "../areas/areaValidateMetadata";
import { areaValidatePostMetadata } from "../areas/areaValidatePostMetadata";
import { areasMetadata } from "../areas/areasMetadata";
import {
	dataChangeContract,
	dataCompareContract,
	dataConvertContract,
	dataRankingsContract,
	dataReleasesContract,
	dataSeriesContract,
	dataValueContract,
} from "../data/dataContract";
import { dataFastifyRoutes } from "../data/dataFastifyRoutes";
import { dataChangeMetadata } from "../data/dataChangeMetadata";
import { dataCompareMetadata } from "../data/dataCompareMetadata";
import { dataConvertMetadata } from "../data/dataConvertMetadata";
import { dataObservationsMetadata } from "../data/dataObservationsMetadata";
import { dataRankingsMetadata } from "../data/dataRankingsMetadata";
import { dataSeriesMetadata } from "../data/dataSeriesMetadata";
import { dataReleasesMetadata } from "../data/dataReleasesMetadata";
import { dataValueMetadata } from "../data/dataValueMetadata";
import { mapResourcesMetadata } from "../mapResources/mapResourcesMetadata";
import { mapResourceMetadata } from "../mapResources/mapResourceMetadata";
import { mapResourceTileJsonMetadata } from "../mapResources/mapResourceTileJsonMetadata";
import { mapResourceFeaturesMetadata } from "../mapResources/mapResourceFeaturesMetadata";
import { mapResourceTileMetadata } from "../mapResources/mapResourceTileMetadata";
import { mapResourceJoinMetadata } from "../mapResources/mapResourceJoinMetadata";
import { mapResourceArchiveMetadata } from "../mapResources/mapResourceArchiveMetadata";
import {
	mapResourcesContract,
	mapResourceContract,
	mapResourceTileJsonContract,
	mapResourceFeaturesContract,
	mapResourceTileContract,
	mapResourceJoinContract,
	mapResourceArchiveContract,
} from "../mapResources/mapResourceContract";
import { mapResourceFastifyRoutes } from "../mapResources/mapResourceFastifyRoutes";
import { measureExportRoutes } from "../data/measureExportRoutes";
import { measureExportMetadata } from "../data/measureExportContract";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import {
	datasets,
	datasetDetail,
	measures,
	measureDetail,
	themes,
	modules,
} from "../catalogue/catalogueContract";
import { catalogueFastifyRoutes } from "../catalogue/catalogueFastifyRoutes";
import { datasetMetadata } from "../catalogue/datasetMetadata";
import { measureMetadata } from "../catalogue/measureMetadata";
import { datasetsMetadata } from "../catalogue/datasetsMetadata";
import { measuresMetadata } from "../catalogue/measuresMetadata";
import { themesMetadata } from "../catalogue/themesMetadata";
import { modulesMetadata } from "../catalogue/modulesMetadata";
import swagger from "@fastify/swagger";
import type { RouteContextFor } from "../runtime/index.ts";
import { atlasRelease } from "./atlasRelease";
import { atlasReleaseRoutes } from "./atlasReleaseRoutes";
import { documentation } from "./documentation";
import { documentationRoutes } from "./documentationRoutes";
import { openapiDescription } from "./openapiDescription";
import { rootRoutes } from "./rootRoutes";
import { rootMetadata } from "./rootMetadata";

export const createContractApp = async (
	context: RouteContextFor<never>,
	setup?: (app: FastifyInstance) => void,
) => {
	const app = Fastify({ exposeHeadRoutes: false });
	setup?.(app);
	await app.register(swagger, {
		openapi: {
			openapi: "3.1.0",
			info: { title: "UK Data Atlas API", version: "1" },
		},
	});
	await app.register(documentationRoutes, { context });
	await app.register(rootRoutes, { context });
	await app.register(atlasReleaseRoutes, { context });
	await app.register(catalogueFastifyRoutes, { context });
	await app.register(boundaryFastifyRoutes, { context });
	await app.register(similarAreasFastifyRoutes, { context });
	await app.register(documentFastifyRoutes, { context });
	await app.register(atlasAssetFastifyRoutes, { context });
	await app.register(coordinateFastifyRoutes, { context });
	await app.register(standingFastifyRoutes, { context });
	await app.register(translationFastifyRoutes, { context });
	await app.register(attributionFastifyRoutes, { context });
	await app.register(analysisFastifyRoutes, { context });
	await app.register(relationshipsFastifyRoutes, { context });
	await app.register(releaseJoinFastifyRoutes, { context });
	await app.register(terrainFastifyRoutes, { context });
	await app.register(bulkFastifyRoutes, { context });
	await app.register(crosswalkFastifyRoutes, { context });
	await app.register(placeFastifyRoutes, { context });
	await app.register(locationFastifyRoutes, { context });
	await app.register(areaCollectionFastifyRoutes, { context });
	await app.register(areaDetailFastifyRoutes, { context });
	await app.register(dataFastifyRoutes, { context });
	await app.register(mapResourceFastifyRoutes, { context });
	await app.register(measureExportRoutes, { context });
	await app.ready();
	return app;
};

/**
 * Fastify names path parameters in camel case and cannot spell a suffix after
 * one, so a few paths are renamed to the form the description publishes.
 */
const openapiPath = (path: string) =>
	path
		.replace("{release}:{join}", "{release}:join")
		.replace("{datasetId}", "{dataset-id}")
		.replace("{measureId}", "{measure-id}")
		.replace("/documents/{documentId}", "/documents/{document-id}.json")
		.replace("/atlas-lookups/{lookupId}", "/atlas-lookups/{lookup-id}.json")
		.replace("/atlas-pages/{pageId}", "/atlas-pages/{page-id}.json")
		.replace("{exportId}", "{export-id}")
		.replace("{terrainId}", "{terrain-id}")
		.replace("{crosswalkId}:{convert}", "{crosswalk-id}:convert")
		.replace("{crosswalkId}", "{crosswalk-id}")
		.replace("{locationId}", "{location-id}")
		.replace(/^\/lookups\/\{lookupId\}$/, "/lookups/{lookup-id}");

/**
 * An object that declares no properties and allows any other is written
 * `type: object`, which says the same and is how the description reads it.
 */
const openObjectAsPlain = <T extends Record<string, unknown>>(schema: T) => {
	const { properties, additionalProperties, ...rest } = schema as Record<
		string,
		unknown
	>;
	const isEmpty = (value: unknown) =>
		typeof value === "object" &&
		value !== null &&
		Object.keys(value).length === 0;
	if (
		properties !== undefined &&
		isEmpty(properties) &&
		isEmpty(additionalProperties)
	)
		return rest as Omit<T, "$schema">;
	return schema as Omit<T, "$schema">;
};

export const generatedPaths = async () => {
	const app = await createContractApp({
		boundaryRegistry: { schemaVersion: 1, contentHash: "", releases: [] },
	});
	const paths = Object.fromEntries(
		Object.entries(app.swagger().paths ?? {}).map(([path, operation]) => [
			openapiPath(path),
			operation,
		]),
	);
	if (!paths["/"]?.get) throw new Error("Missing Fastify operation: /");
	Object.assign(paths["/"].get, rootMetadata);
	for (const route of [openapiDescription, documentation, atlasRelease]) {
		const operation = paths[route.path]?.get;
		if (!operation)
			throw new Error(`Missing Fastify operation: ${route.path}`);
		operation.responses["503"] = route.responses[503];
		if (route.path === atlasRelease.path) {
			const { schema, ...media } =
				atlasRelease.responses[200].content["application/json"];
			operation.responses["200"] = {
				description: atlasRelease.responses[200].description,
				content: {
					"application/json": {
						...media,
						schema: {
							$ref: "#/components/schemas/AtlasReleaseEnvelope",
						},
					},
				},
			};
		}
	}
	for (const [path, metadata, definition] of [
		["/boundaries", boundariesMetadata, boundaries],
		[
			"/boundary-releases:resolve",
			resolveBoundaryMetadata,
			resolveBoundary,
		],
		[
			"/boundary-releases:compare",
			compareBoundaryMetadata,
			compareBoundary,
		],
		["/boundary-releases", boundaryReleasesMetadata, boundaryReleases],
		[
			"/boundary-releases/{geography}/{release}",
			boundaryReleaseMetadata,
			boundaryReleaseDetail,
		],
		["/datasets", datasetsMetadata, datasets],
		["/datasets/{dataset-id}", datasetMetadata, datasetDetail],
		["/measures", measuresMetadata, measures],
		["/measures/{measure-id}", measureMetadata, measureDetail],
		["/themes", themesMetadata, themes],
		["/modules", modulesMetadata, modules],
		[
			"/areas/{geography}/{code}/similar",
			similarAreasMetadata,
			similarAreasContract,
		],
		["/documents/{document-id}.json", documentMetadata, documentContract],
		[
			"/atlas-lookups/{lookup-id}.json",
			atlasLookupMetadata,
			atlasLookupContract,
		],
		["/atlas-pages/{page-id}.json", atlasPageMetadata, atlasPageContract],
		["/coordinates:convert", coordinateMetadata, coordinateContract],
		["/standing", standingMetadata, standingContract],
		["/translations", translationMetadata, translationContract],
		["/attribution", attributionMetadata, attributionContract],
		[
			"/analysis-geographies",
			analysisGeographiesMetadata,
			analysisGeographiesContract,
		],
		["/analysis:plan", analysisPlanMetadata, analysisPlanContract],
		["/relationships", relationshipsMetadata, relationshipsContract],
		["/terrain", terrainMetadata, terrainCatalogueContract],
		[
			"/terrain/{terrain-id}",
			terrainProductMetadata,
			terrainProductContract,
		],
		[
			"/terrain/elevation/point",
			terrainPointMetadata,
			terrainPointContract,
		],
		["/crosswalks", crosswalksMetadata, crosswalksContract],
		[
			"/crosswalks/{crosswalk-id}",
			crosswalkDetailMetadata,
			crosswalkDetailContract,
		],
		[
			"/crosswalks/{crosswalk-id}/records",
			crosswalkRecordsMetadata,
			crosswalkRecordsContract,
		],
		["/places", placesMetadata, placesContract],
		["/postcodes/{postcode}", postcodeMetadata, postcodeContract],
		["/locations", locationsMetadata, locationsContract],
		[
			"/locations/alternatives",
			locationAlternativesMetadata,
			locationAlternativesContract,
		],
		["/locations/{location-id}", locationMetadata, locationContract],
		[
			"/locations/{location-id}/comparison",
			locationComparisonMetadata,
			locationComparisonContract,
		],
		[
			"/locations/{location-id}/geometry",
			locationGeometryMetadata,
			locationGeometryContract,
		],
		[
			"/locations/{location-id}/members",
			locationMembersMetadata,
			locationMembersContract,
		],
		[
			"/locations/{location-id}/parents",
			locationParentsMetadata,
			locationParentsContract,
		],
		["/areas", areasMetadata, areasContract],
		["/areas:intersects", areaIntersectsMetadata, areaIntersectsContract],
		["/areas:contains", areaContainsMetadata, areaContainsContract],
		["/areas:near", areaNearMetadata, areaNearContract],
		["/areas:validate", areaValidateMetadata, areaValidateContract],
		["/areas/{geography}/{release}/{code}", areaMetadata, areaContract],
		[
			"/areas/{geography}/{release}/{code}/relationships",
			areaRelationshipsMetadata,
			areaRelationshipsContract,
		],
		[
			"/areas/{geography}/{release}/{code}/history",
			areaHistoryMetadata,
			areaHistoryContract,
		],
		[
			"/areas/{geography}/{release}/{code}/parents",
			areaParentsMetadata,
			areaParentsContract,
		],
		[
			"/areas/{geography}/{release}/{code}/children",
			areaChildrenMetadata,
			areaChildrenContract,
		],
		[
			"/areas/{geography}/{release}/{code}/children/geometry",
			areaChildrenGeometryMetadata,
			areaChildrenGeometryContract,
		],
		[
			"/areas/{geography}/{release}/{code}/neighbours",
			areaNeighboursMetadata,
			areaNeighboursContract,
		],
		[
			"/areas/{geography}/{release}/{code}/overlap",
			areaOverlapMetadata,
			areaOverlapContract,
		],
		[
			"/areas/{geography}/{release}/{code}/geometry",
			areaGeometryMetadata,
			areaGeometryContract,
		],
		[
			"/data/{measure-id}/convert",
			dataConvertMetadata,
			dataConvertContract,
		],
		["/data/{measure-id}/series", dataSeriesMetadata, dataSeriesContract],
		[
			"/data/{measure-id}/releases",
			dataReleasesMetadata,
			dataReleasesContract,
		],
		[
			"/data/{measure-id}/rankings",
			dataRankingsMetadata,
			dataRankingsContract,
		],
		["/data/{measure-id}/value", dataValueMetadata, dataValueContract],
		["/data/{measure-id}/change", dataChangeMetadata, dataChangeContract],
		[
			"/data/{measure-id}/compare",
			dataCompareMetadata,
			dataCompareContract,
		],
	] as const) {
		const operation = paths[path]?.get;
		if (!operation) throw new Error(`Missing Fastify operation: ${path}`);
		// A response described only in words publishes no body schema.
		if (!("content" in metadata.responses[200])) {
			Object.assign(operation, metadata);
			continue;
		}
		const { $schema, ...described } = openObjectAsPlain(
			z.toJSONSchema(
				definition.responses[200].content["application/json"].schema,
			),
		);
		// A schema the description shares by reference keeps that reference.
		const published = metadata.responses[200].content[
			"application/json"
		] as { schema?: { $ref?: string } };
		const schema = published.schema?.$ref ? published.schema : described;
		Object.assign(operation, metadata, {
			responses: {
				...metadata.responses,
				200: {
					...metadata.responses[200],
					content: {
						"application/json": {
							...metadata.responses[200].content[
								"application/json"
							],
							schema,
						},
					},
				},
			},
		});
	}
	const joinOperation =
		paths["/boundary-releases/{geography}/{release}:join"]?.post;
	if (!joinOperation)
		throw new Error("Missing Fastify operation: release join");
	// The description names a second, GeoJSON media type and a request body.
	Object.assign(joinOperation, releaseJoinMetadata);
	const convertOperation = paths["/crosswalks/{crosswalk-id}:convert"]?.post;
	if (!convertOperation)
		throw new Error("Missing Fastify operation: crosswalk conversion");
	// The description names a request body and several error responses.
	Object.assign(convertOperation, crosswalkConvertMetadata);
	const postcodeBatchOperation = paths["/postcodes:batch"]?.post;
	if (!postcodeBatchOperation)
		throw new Error("Missing Fastify operation: postcode batch");
	// The description names a request body and several error responses.
	Object.assign(postcodeBatchOperation, postcodeBatchMetadata);
	const validatePostOperation = paths["/areas:validate"]?.post;
	if (!validatePostOperation)
		throw new Error("Missing Fastify operation: area validation POST");
	// The description names a request body and several error responses.
	Object.assign(validatePostOperation, areaValidatePostMetadata);
	const containsBatchOperation = paths["/areas:containsBatch"]?.post;
	if (!containsBatchOperation)
		throw new Error("Missing Fastify operation: area contains batch");
	Object.assign(containsBatchOperation, areaContainsBatchMetadata);
	const profileOperation = paths["/areas:profile"]?.post;
	if (!profileOperation)
		throw new Error("Missing Fastify operation: area profile");
	Object.assign(profileOperation, areaProfileMetadata);
	// Bulk resources and measure tables are published as the description gives
	// them: a manifest by reference, and downloads in several media types.
	for (const [path, metadata] of [
		["/exports", exportsMetadata],
		["/exports/{export-id}", exportDetailMetadata],
		["/lookups", lookupsMetadata],
		["/lookups/{lookup-id}", lookupDetailMetadata],
		["/data/{measure-id}", dataObservationsMetadata],
		["/map-resources", mapResourcesMetadata],
		["/map-resources/{geography}/{release}", mapResourceMetadata],
		[
			"/map-resources/{geography}/{release}/tiles.json",
			mapResourceTileJsonMetadata,
		],
		[
			"/map-resources/{geography}/{release}/features",
			mapResourceFeaturesMetadata,
		],
		[
			"/map-resources/{geography}/{release}/tiles/{z}/{x}/{y}.mvt",
			mapResourceTileMetadata,
		],
		[
			"/map-resources/{geography}/{release}/join/{measure-id}",
			mapResourceJoinMetadata,
		],
		[
			"/map-resources/{geography}/{release}.pmtiles",
			mapResourceArchiveMetadata,
		],
	] as const) {
		const operation = paths[path]?.get;
		if (!operation) throw new Error(`Missing Fastify operation: ${path}`);
		Object.assign(operation, metadata);
	}
	const exportOperation = paths["/data/{measure-id}/export"]?.get;
	if (!exportOperation)
		throw new Error("Missing Fastify operation: measure export");
	Object.assign(exportOperation, measureExportMetadata);
	await app.close();
	return paths;
};
