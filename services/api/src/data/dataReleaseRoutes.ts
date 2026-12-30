import { parseExactReleaseReference } from "@uk-data-atlas/areas";
import {
	countReleaseValues,
	readReleaseConversions,
	readReleaseValues,
} from "@uk-data-atlas/measures";
import { publicSeriesMeasure } from "../dimensions/publicSeriesMeasure.ts";
import { statedDefaults } from "./dataDefaults";
import {
	openReleaseReading,
	publicValue,
	unsupportedTarget,
} from "./releaseSeries.ts";
import {
	envelope,
	invalidQuery,
	problem,
	type ApiResponse,
	type RouteRequest,
} from "../runtime/index.ts";

const NOTE =
	"A native value is the release's own published value, unchanged. An exact value regroups whole source areas on the named crosswalks; a weighted one also splits some, in proportion to the basis. Values were converted when the atlas was built, under the rules in /docs/conversion-accuracy.";

/**
 * A measure across the standard boundary releases: how it stands on each,
 * or with `on`, every area's value on one of them in one period.
 */
export const handleDataReleaseRoutes = ({
	context,
	releaseId,
	parsedUrl,
	segments,
	series: selectedSeries,
}: RouteRequest): ApiResponse | undefined => {
	if (
		segments.length !== 4 ||
		segments[0] !== "v1" ||
		segments[1] !== "data" ||
		segments[3] !== "releases"
	)
		return undefined;
	const { dataCatalog } = context;
	if (!dataCatalog)
		return problem(
			503,
			"Catalogue Unavailable",
			"Build the data catalogue before reading a measure on boundary releases.",
		);
	const publicId = segments[2]!;
	const measure =
		selectedSeries?.catalogueMeasure ??
		dataCatalog.measures.find((candidate) => candidate.id === publicId);
	if (!measure)
		return problem(404, "Not Found", "No published measure has that id.");
	const onParameter = parsedUrl.searchParams.get("on");
	const on =
		onParameter === null
			? undefined
			: parseExactReleaseReference(onParameter);
	if (on === null)
		return invalidQuery(
			"on must be one geography/release pair, such as ward/2026-05-uk-bgc.",
		);
	const period = parsedUrl.searchParams.get("period") ?? undefined;
	if (period !== undefined && !on)
		return invalidQuery(
			"period chooses the values served on one release, so give on= with it.",
		);
	const datasetId = parsedUrl.searchParams.get("datasetId");
	const reading = openReleaseReading({
		context,
		measure,
		selectedSeries,
		publicId,
		datasetId,
	});
	if ("status" in reading) return reading;
	const { database, cacheKey, candidates, label } = reading;
	const publicMeasure = publicSeriesMeasure(
		measure,
		selectedSeries,
		publicId,
		dataCatalog,
		context.measureDimensions,
	);
	const provenance = (id: string) => ({
		atlasRelease: { id: releaseId, href: "/v1/atlas-release" },
		dataset: { id, href: `/v1/datasets/${id}` },
		note: NOTE,
	});
	try {
		// Where several datasets publish the measure, each release is served
		// from the one holding the most values on it, and the choice is stated.
		const conversions = candidates.map(([id, spec]) => ({
			datasetId: id,
			spec,
			releases: readReleaseConversions(database, spec, label, cacheKey),
		}));
		const bestOn = (geography: string, release: string) => {
			const rows = conversions.flatMap(
				({ datasetId: id, spec, releases }) =>
					releases
						.filter(
							(row) =>
								row.geography === geography &&
								row.release === release,
						)
						.map((row) => ({ datasetId: id, spec, release: row })),
			);
			const holding = rows.filter(
				({ release: row }) =>
					row.nativePeriods.length + row.convertedPeriods.length > 0,
			);
			if (holding.length < 2) return holding[0] ?? rows[0];
			const target = { geography, release };
			return holding
				.map((row) => ({
					...row,
					held: countReleaseValues(
						database,
						row.spec,
						target,
						period,
						label,
						cacheKey,
					),
				}))
				.reduce((best, next) => (next.held > best.held ? next : best));
		};
		if (!on) {
			const keys = new Map<string, [string, string]>();
			for (const { releases } of conversions)
				for (const row of releases)
					keys.set(`${row.geography}/${row.release}`, [
						row.geography,
						row.release,
					]);
			return {
				status: 200,
				body: envelope(releaseId, {
					measure: publicMeasure,
					releases: [...keys.values()].flatMap(
						([geography, release]) => {
							const best = bestOn(geography, release);
							if (!best) return [];
							const query =
								candidates.length > 1
									? `&datasetId=${encodeURIComponent(best.datasetId)}`
									: "";
							return [
								{
									...best.release,
									datasetId: best.datasetId,
									href: `/v1/data/${publicId}/releases?on=${geography}/${release}${query}`,
								},
							];
						},
					),
					provenance: {
						atlasRelease: {
							id: releaseId,
							href: "/v1/atlas-release",
						},
						note: NOTE,
					},
				}),
			};
		}
		const target = { geography: on.geography, release: on.boundaryRelease };
		const refused = unsupportedTarget(reading.releases, target);
		if (refused) return refused;
		const best = bestOn(target.geography, target.release);
		const [chosenId, chosenSpec] =
			candidates.find(([id]) => id === best?.datasetId) ?? candidates[0]!;
		const values = readReleaseValues(
			database,
			chosenSpec,
			target,
			period,
			label,
			cacheKey,
		);
		if (!values)
			return problem(
				404,
				"Not Found",
				`${target.geography}/${target.release} holds no areas.`,
			);
		const chosen = { datasetId: chosenId };
		if (values.period === null)
			return problem(
				404,
				"Not Found",
				period === undefined
					? `No source of ${publicId} holds a value on ${target.geography}/${target.release}, published or converted.`
					: `${publicId} holds no value for period ${period} on ${target.geography}/${target.release}. Held periods: ${values.periods.map((row) => row.period).join(", ") || "none"}.`,
			);
		return {
			status: 200,
			body: envelope(releaseId, {
				measure: publicMeasure,
				on: {
					geography: target.geography,
					boundaryRelease: target.release,
				},
				datasetId: chosen.datasetId,
				period: values.period,
				...statedDefaults({
					...(candidates.length > 1
						? { datasetId: chosen.datasetId }
						: {}),
					...(period === undefined ? { period: values.period } : {}),
				}),
				periods: values.periods,
				...(values.conversion ? { conversion: values.conversion } : {}),
				provenance: provenance(chosen.datasetId),
				values: values.values.map(
					({ areaCode, areaName, ...value }) => ({
						areaCode,
						areaName,
						...publicValue(value),
					}),
				),
				gaps: values.gaps,
			}),
		};
	} finally {
		database.release();
	}
};
