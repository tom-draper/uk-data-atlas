import {
	atlasAssetNotFound,
	atlasAssetResponse,
} from "@/lib/data/atlasAssetResponse";

export const runtime = "nodejs";

/**
 * A lookup at `<id>.json`, which browsers revalidate, or at
 * `<sha256>/<id>.json`, which they keep.
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ path: string[] }> },
) {
	const { path } = await params;
	if (path.length > 2) return atlasAssetNotFound();
	const [file, sha256] = [...path].reverse();
	return atlasAssetResponse(
		request,
		Promise.resolve({ file: file! }),
		"lookups",
		sha256,
	);
}
