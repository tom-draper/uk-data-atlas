import { conversionManifest, convertedValues } from "@/lib/conversion/server";
import { isScaleTarget, SCALE_TARGETS } from "@/lib/conversion/types";

export const runtime = "nodejs";

/**
 * A declared dataset's map measure on other boundary sets, from the build's
 * converted series. Without `geography` it lists each target's state; with
 * one it returns that target's values. The data only changes with a deploy.
 */

const SUCCESS_CACHE = "public, max-age=300, stale-while-revalidate=86400";
const SLUG = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,80}$/;

const json = (status: number, body: unknown, cache: string) =>
	Response.json(body, { status, headers: { "Cache-Control": cache } });

const refusal = (status: number, code: string, detail: string) =>
	json(status, { error: { code, detail } }, "no-store");

type Context = { params: Promise<{ dataset: string }> };

export async function GET(request: Request, { params }: Context) {
	const { dataset } = await params;
	if (!SLUG.test(dataset))
		return refusal(404, "unknown_dataset", "No such dataset.");
	const search = new URL(request.url).searchParams;
	const measure = search.get("measure") ?? undefined;
	if (measure !== undefined && !SLUG.test(measure))
		return refusal(400, "invalid_query", "measure is not a measure id.");
	const yearText = search.get("year");
	const year = yearText === null ? undefined : Number(yearText);
	if (year !== undefined && !Number.isInteger(year))
		return refusal(400, "invalid_query", "year must be a whole year.");
	const geography = search.get("geography");
	const query = { dataset, measure, year };
	try {
		if (geography === null) {
			const manifest = conversionManifest(query);
			return manifest
				? json(200, manifest, SUCCESS_CACHE)
				: refusal(404, "unknown_dataset", "No such dataset.");
		}
		if (!isScaleTarget(geography))
			return refusal(
				400,
				"invalid_query",
				`geography must be one of ${Object.keys(SCALE_TARGETS).join(", ")}.`,
			);
		const values = convertedValues(query, geography);
		if (!values) return refusal(404, "unknown_dataset", "No such dataset.");
		return "reason" in values
			? refusal(422, "not_convertible", values.reason)
			: json(200, values, SUCCESS_CACHE);
	} catch {
		return refusal(
			503,
			"catalogue_unavailable",
			"The converted series are not available: build them with pnpm data:build.",
		);
	}
}
