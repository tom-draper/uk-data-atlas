import { rankingRow, resolveRanking } from "@/lib/atlas/rankingRows";
import { rankedValueLabel } from "@/lib/atlas/rankings";

export const runtime = "nodejs";

/** A cell quoted where its text would otherwise break the row. */
const cell = (value: number | string | null | undefined) => {
	if (value === null || value === undefined) return "";
	const text = String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Every row of a ranking, its values unformatted, for a spreadsheet. */
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ location: string; map: string }> },
) {
	const resolved = await resolveRanking(await params);
	const { location, map, key, ranking, areas } = resolved;
	const rows = areas.map((area, index) => ({
		area,
		row: rankingRow(resolved, area, index),
	}));
	// Wards name their council, as the table does.
	const council = rows.some(({ row }) => row.note);
	const header = [
		"Rank",
		"Code",
		"Name",
		...(council ? ["Council"] : []),
		rankedValueLabel(map),
		...(ranking.columns ?? []).map(({ label }) => label),
	];
	const lines = [
		header,
		...rows.map(({ area, row }) => [
			row.rank,
			area.code,
			area.name,
			...(council ? [row.note] : []),
			area.value,
			...(ranking.columns ?? []).map(
				(_, index) => area.extra?.[index] ?? null,
			),
		]),
	].map((line) => line.map(cell).join(","));
	// The byte order mark tells Excel the file is UTF-8, for "Ynys Môn".
	return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="${location.slug}-${key}.csv"`,
			"Cache-Control": "public, max-age=3600",
		},
	});
}
