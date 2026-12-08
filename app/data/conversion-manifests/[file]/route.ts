import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { conversionManifestsDirectory } from "@/lib/conversion/manifestFiles";

export const runtime = "nodejs";

/**
 * A dataset's precomputed boundary scale manifests, from
 * `scripts/build-conversion-manifests.mts`. Nginx serves the exported copies
 * in production; this answers in development and for files it lacks.
 */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ file: string }> },
) {
	const { file } = await params;
	const body = /^[a-z0-9][a-z0-9-]{0,80}\.json$/.test(file)
		? await readFile(
				join(conversionManifestsDirectory(process.cwd()), file),
			).catch(() => undefined)
		: undefined;
	if (!body)
		return new Response(null, {
			status: 404,
			headers: { "Cache-Control": "no-store" },
		});
	return new Response(new Uint8Array(body), {
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			// Not versioned, so browsers revalidate.
			"Cache-Control": "public, max-age=0, must-revalidate",
		},
	});
}
