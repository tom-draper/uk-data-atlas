import { atlasAssetResponse } from "@/lib/data/atlasAssetResponse";

export const runtime = "nodejs";

export function GET(
	request: Request,
	{ params }: { params: Promise<{ file: string }> },
) {
	return atlasAssetResponse(request, params, "lookups");
}
