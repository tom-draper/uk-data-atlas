import { requireGeography } from "../runtime/index.ts";
import { cursorScope, mismatchedCursor, paginate } from "../http/pagination";
import { envelope, type ApiResponse } from "../runtime/index.ts";
import type { RouteRequestFor } from "../runtime/index.ts";
import { servedCrosswalk } from "./servedCrosswalk.ts";

/** Published crosswalk metadata and stable record pagination. */
export const handleCrosswalkRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
}: RouteRequestFor<"missingRequirement" | "crosswalk" | "crosswalkSummaries">):
	ApiResponse | undefined => {
	const resolver = context.geographyResolver;
	if (
		segments.length === 2 &&
		segments[0] === "v1" &&
		segments[1] === "crosswalks"
	) {
		const unavailable = requireGeography(resolver, "crosswalks");
		if (unavailable) return unavailable;
		return {
			status: 200,
			body: envelope(releaseId, resolver.crosswalkSummaries()),
		};
	}
	if (
		segments.length === 3 &&
		segments[0] === "v1" &&
		segments[1] === "crosswalks"
	) {
		const served = servedCrosswalk(
			resolver,
			segments[2]!,
			parsedUrl.searchParams.get("basis"),
		);
		if ("problem" in served) return served.problem;
		const { records, ...metadata } = served.crosswalk;
		return { status: 200, body: envelope(releaseId, metadata) };
	}
	if (
		segments.length === 4 &&
		segments[0] === "v1" &&
		segments[1] === "crosswalks" &&
		segments[3] === "records"
	) {
		const basis = parsedUrl.searchParams.get("basis");
		const served = servedCrosswalk(resolver, segments[2]!, basis);
		if ("problem" in served) return served.problem;
		const { crosswalk } = served;
		const source = parsedUrl.searchParams.get("source");
		if (source !== null && parsedUrl.searchParams.get("cursor"))
			return mismatchedCursor();
		if (source !== null)
			return {
				status: 200,
				body: envelope(
					releaseId,
					(
						crosswalk.records as Array<{ source: { code: string } }>
					).filter((record) => record.source.code === source),
				),
			};
		const page = paginate(
			parsedUrl,
			crosswalk.records as Array<{ source: { code: string } }>,
			{
				keyOf: (record) => record.source.code,
				subject: "crosswalk",
				scope: cursorScope(
					releaseId,
					segments,
					...(basis === null ? [] : [basis]),
				),
			},
		);
		if ("problem" in page) return page.problem;
		return {
			status: 200,
			body: envelope(releaseId, page.items, page.nextCursor),
		};
	}
	return undefined;
};
