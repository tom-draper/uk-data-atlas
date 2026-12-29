import { notFound } from "next/navigation";
import { rankingMapData } from "@/lib/atlas/rankingMap";
import { resolveRanking } from "@/lib/atlas/rankingRows";

export const runtime = "nodejs";

/** The areas the map on a ranking page draws. */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ location: string; map: string }> },
) {
	const resolved = await resolveRanking(await params);
	const data = rankingMapData(resolved, resolved.areas);
	if (!data) notFound();
	return Response.json(data, {
		headers: { "Cache-Control": "public, max-age=3600" },
	});
}
