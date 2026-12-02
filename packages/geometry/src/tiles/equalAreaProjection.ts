// The equal-area projection and area definition live in the browser-safe
// datasets package, so the website's fallback areas match the build's.
export {
	edgeLengthM,
	geometryAreaM2,
	multiPolygonAreaM2,
	polygonAreaM2,
	polygonPerimeterM,
	polygonsOf,
	polygonWidthM,
	projectEqualArea,
	unprojectEqualArea,
} from "@uk-data-atlas/datasets";
