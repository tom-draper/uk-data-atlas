import { route } from "../contract/servedContract";
import { locationAlternativesMetadata } from "./locationAlternativesMetadata";
import { locationComparisonMetadata } from "./locationComparisonMetadata";
import { locationGeometryMetadata } from "./locationGeometryMetadata";
import { locationMembersMetadata } from "./locationMembersMetadata";
import { locationMetadata } from "./locationMetadata";
import { locationParentsMetadata } from "./locationParentsMetadata";
import { locationsMetadata } from "./locationsMetadata";

export const locationsContract = route("get", "/locations", locationsMetadata);
export const locationAlternativesContract = route(
	"get",
	"/locations/alternatives",
	locationAlternativesMetadata,
);
export const locationContract = route(
	"get",
	"/locations/:locationId",
	locationMetadata,
);
export const locationComparisonContract = route(
	"get",
	"/locations/:locationId/comparison",
	locationComparisonMetadata,
);
export const locationGeometryContract = route(
	"get",
	"/locations/:locationId/geometry",
	locationGeometryMetadata,
);
export const locationMembersContract = route(
	"get",
	"/locations/:locationId/members",
	locationMembersMetadata,
);
export const locationParentsContract = route(
	"get",
	"/locations/:locationId/parents",
	locationParentsMetadata,
);
