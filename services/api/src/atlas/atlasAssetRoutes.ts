import type { StoredFile } from "@uk-data-atlas/artifacts";
import { envelope, problem, type ApiResponse } from "../runtime/index.ts";
import type { RouteRequestFor } from "../runtime/index.ts";

/** Serves `/v1/<segment>/<id>.json` from the built files of one kind. */
const atlasAssetRoute =
	(
		segment: string,
		noun: string,
		files: (
			context: RouteRequestFor<never>["context"],
		) => Map<string, StoredFile> | undefined,
	) =>
	({
		context,
		releaseId,
		segments,
	}: RouteRequestFor<never>): ApiResponse | undefined => {
		if (
			segments.length !== 3 ||
			segments[0] !== "v1" ||
			segments[1] !== segment ||
			!segments[2]?.endsWith(".json")
		)
			return undefined;
		const id = segments[2].slice(0, -".json".length);
		const built = files(context);
		const file = built?.get(id);
		if (file)
			return {
				status: 200,
				body: envelope(releaseId, {
					id,
					href: `/v1/${segment}/${id}.json`,
					contentHash: file.contentHash,
				}),
				representation: { contentType: "application/json", body: file },
			};
		return built?.size
			? problem(404, "Not Found", `No ${noun} matches that id.`)
			: problem(
					503,
					"Catalogue Unavailable",
					`Build the ${noun}s before downloading them.`,
				);
	};

export const handleAtlasPageRoutes = atlasAssetRoute(
	"atlas-pages",
	"atlas page",
	(context) => context.atlasPages,
);

export const handleAtlasLookupRoutes = atlasAssetRoute(
	"atlas-lookups",
	"atlas lookup",
	(context) => context.atlasLookups,
);
