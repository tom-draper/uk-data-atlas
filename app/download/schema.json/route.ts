import { readSchema } from "@/lib/download/schema.server";

/** Written at build time, since the website server may not hold the database. */
export const dynamic = "force-static";

export function GET() {
	return Response.json(readSchema() ?? []);
}
