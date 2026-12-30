import { postcodeAreas } from "@/lib/places/postcodeAreas";

export const runtime = "nodejs";

/** The council and ward of a postcode, for the atlas's search. */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ postcode: string }> },
) {
	const areas = await postcodeAreas((await params).postcode);
	return areas
		? Response.json(areas, {
				headers: { "Cache-Control": "public, max-age=3600" },
			})
		: Response.json({ error: "No such postcode" }, { status: 404 });
}
