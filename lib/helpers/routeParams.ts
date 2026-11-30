import { notFound } from "next/navigation";

/**
 * A path segment as written, with any escapes still in it decoded. An escape
 * that does not decode, such as a lone "%", is not a page, so it answers 404
 * rather than throwing.
 */
export function decodeParam(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		notFound();
	}
}
