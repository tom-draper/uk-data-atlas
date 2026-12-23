import {
	readPayload,
	readPayloadEntries,
} from "@/lib/data/payloadEntries.server";
import { parsePayloadKeys } from "@/lib/data/payloadKeys";

export const runtime = "nodejs";

type Context = { params: Promise<{ sha256: string; output: string }> };

const notFound = () =>
	new Response(null, {
		status: 404,
		headers: { "Cache-Control": "no-store" },
	});

/**
 * One catalogue payload. `?keys=2024,le` returns only those top-level entries,
 * so a card reading one year does not download every year (see
 * `lib/data/payloadKeys.ts`).
 */
export async function GET(request: Request, { params }: Context) {
	const { sha256, output } = await params;
	if (!/^[a-f0-9]{64}$/.test(sha256) || !/^[a-z0-9-]+\.json$/.test(output))
		return notFound();
	const name = output.slice(0, -5);
	const keysParam = new URL(request.url).searchParams.get("keys");
	const keys = parsePayloadKeys(keysParam);
	if (keysParam !== null && keys === null) return notFound();
	const body = keys
		? readPayloadEntries(name, sha256, keys)
		: readPayload(name, sha256);
	if (body === undefined) return notFound();
	// The ETag names the JSON, so it is the same in every encoding.
	const variant = keys ? `${sha256}:${keys.join(",")}` : sha256;
	return new Response(body, {
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "public, max-age=31536000, immutable",
			ETag: `W/"${variant}"`,
			Vary: "Accept-Encoding",
			"Content-Length": String(body.length),
		},
	});
}
