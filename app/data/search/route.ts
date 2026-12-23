import { siteIndex } from "@/lib/search/siteIndex";

export const runtime = "nodejs";

/** Every page of the site but its places, for the search in the menu. */
export async function GET() {
	return Response.json(await siteIndex(), {
		headers: { "Cache-Control": "public, max-age=3600" },
	});
}
