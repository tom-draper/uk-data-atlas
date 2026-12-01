import { route } from "../contract/servedContract";
import { atlasLookupMetadata } from "./atlasLookupMetadata";
import { atlasPageMetadata } from "./atlasPageMetadata";

export const atlasPageContract = route(
	"get",
	"/atlas-pages/:pageId",
	atlasPageMetadata,
);

export const atlasLookupContract = route(
	"get",
	"/atlas-lookups/:lookupId",
	atlasLookupMetadata,
);
