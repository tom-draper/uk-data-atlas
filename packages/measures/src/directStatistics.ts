import {
	periods,
	type DeclaredDataset,
	type DeclaredField,
	type DeclaredHeader,
	type DeclaredRecords,
	type DeclaredRelease,
	type DirectPart,
	type AreaRelationship,
} from "@uk-data-atlas/datasets";
import type {
	AreaIndex,
	AreaRelease,
	StatisticsDataset,
	StatisticsElection,
	StatisticsPeriod,
} from "./atlasStatistics.ts";
import {
	assembleStatistics,
	declaredMemberCodes,
	memberCode,
	statisticsSeriesIdentity,
	type DeclaredManifestEntry,
	type StatisticsAssemblyOptions,
} from "./declaredStatistics.ts";

/**
 * Statistics rows for a dataset read straight from its sources. The parts come
 * from the declaration's `direct.read`; everything else is as for a compiled
 * dataset: the same fields name the measures and dimensions, the same
 * assembly plans the series and the same writer stores them.
 *
 * Only what tables of areas and elections need is supported: no discovered
 * (undeclared) dimension parents. An election's contest and elected text is
 * given by each record, and its `contest` and `elected` paths are not read.
 */
export function directStatistics(
	config: DeclaredDataset,
	parts: readonly DirectPart[] | (() => readonly DirectPart[]),
	entry: DeclaredManifestEntry,
	options?: StatisticsAssemblyOptions,
): (areas: AreaIndex) => StatisticsDataset {
	const type = config.type;
	if (!config.payload)
		throw new Error(
			`${type}: a direct dataset needs a payload declaration`,
		);
	const sets = config.records ?? [
		{
			from: "data",
			release: config.release,
			alsoIn: config.alsoIn,
			copyTo: config.copyTo,
		},
	];
	const measures = new Set(config.measures.map(({ slug }) => slug));
	const dimensions = new Set(
		(config.dimensions ?? []).map(({ slug }) => slug),
	);
	const declared = declaredMemberCodes(config);
	/** The dimensions a part's fields bind or fix, in the form a value names them. */
	const shapesOf = (fields: readonly DeclaredField[]) =>
		fields.map((field) => ({
			measure: field.measure,
			slugs: new Set([
				...Object.keys(field.members ?? {}),
				...field.path
					.split(".")
					.flatMap(
						(part) =>
							/^\{([a-z0-9-]+)\}$/.exec(part)?.slice(1) ?? [],
					)
					.filter((binding) => binding !== "period"),
			]),
			periods: field.path.includes("{period}"),
		}));
	const staticShapes =
		typeof config.fields === "function"
			? undefined
			: shapesOf(config.fields);
	const nameFieldOf = (set: DeclaredRecords) =>
		typeof config.name === "string"
			? config.name
			: typeof config.name === "function" || config.name === undefined
				? undefined
				: config.name[set.from];

	return (areas) => {
		const headerOf = (key: string): DeclaredHeader => {
			// A part named by a label ("2001-2003") is the one part it yields.
			const parts = config.payload!.parts([key]);
			const found =
				parts.find((part) => part.key === key) ??
				(parts.length === 1 ? parts[0] : undefined);
			if (!found)
				throw new Error(`${type}: the payload has no part ${key}`);
			return found.header;
		};
		const releasesOf = (
			set: DeclaredRecords,
			header: DeclaredHeader,
		): DeclaredRelease[] => [
			set.release
				? set.release(header)
				: {
						geography: String(header.boundaryType),
						year: Number(header.boundaryYear),
					},
			...(typeof set.alsoIn === "function"
				? set.alsoIn(header)
				: (set.alsoIn ?? [])),
		];
		const heldOf = (releases: DeclaredRelease[], context: string) => {
			const found = releases.flatMap((release) => {
				const match = areas.find(release.geography, release.year);
				return match ? [match] : [];
			});
			if (found.length === 0)
				throw new Error(
					`${context}: the atlas holds none of ${releases.map(({ geography, year }) => `${geography} ${year}`).join(", ")}`,
				);
			return found;
		};

		function* walk(
			onMember?: (dimension: string, key: string) => void,
			onName?: (release: AreaRelease, code: string, name: string) => void,
			onKey?: (release: AreaRelease, code: string, key: string) => void,
			onRelation?: (relation: {
				relation: AreaRelationship;
				period: string;
				child: { release: AreaRelease; code: string };
				parent: { release: AreaRelease; code: string };
			}) => void,
			onElection?: (election: StatisticsElection) => void,
		) {
			for (const part of typeof parts === "function" ? parts() : parts) {
				const context = `${type} ${part.key}`;
				const header = headerOf(part.key);
				const topPeriod: StatisticsPeriod = config.period
					? config.period(part.key, header)
					: /^\d{4}$/.test(part.key)
						? periods.year(Number(part.key))
						: (() => {
								throw new Error(
									`${context}: ${part.key} is not a year; declare its period`,
								);
							})();
				const shapes =
					staticShapes ??
					shapesOf(
						(
							config.fields as (
								key: string,
								header: DeclaredHeader,
							) => DeclaredField[]
						)(part.key, header),
					);
				// Values in a part repeat the same measure and member combinations
				// for every area. Validate and normalise each combination once.
				const seriesByMeasure = new Map<
					string,
					Map<
						string | undefined,
						{
							members: Record<string, string>;
							identities: Map<AreaRelease, string>;
						}
					>
				>();
				const codeOf = (key: string) =>
					typeof config.keys === "function"
						? config.keys(key, header)
						: (config.keys?.[key] ?? key);
				const contests: StatisticsElection["contests"] = [];
				for (const [index, set] of sets.entries()) {
					const candidates = heldOf(releasesOf(set, header), context);
					const copies = (set.copyTo ?? []).flatMap((copy) => {
						const match = areas.find(copy.geography, copy.year);
						return match ? [match] : [];
					});
					const nameField = nameFieldOf(set);
					const parents = (config.parents ?? []).filter(
						(parent) =>
							!parent.sets || parent.sets.includes(set.from),
					);
					const parentReleases = new Map<
						(typeof parents)[number],
						AreaRelease[]
					>();
					const records =
						index === 0
							? part.records
							: part.recordSets?.[set.from];
					if (!records)
						throw new Error(
							`${context} has no ${set.from} records`,
						);
					const placed: AreaRelease[] = [];
					for (const record of records) {
						const code = codeOf(record.code);
						let release: AreaRelease | undefined;
						for (const candidate of candidates) {
							if (areas.has(candidate, code)) {
								release = candidate;
								break;
							}
						}
						if (!release) {
							if (
								config.exclude?.some(({ codes }) =>
									codes.test(code),
								)
							)
								continue;
							throw new Error(
								`${context}: area ${code} is in no listed release`,
							);
						}
						/** The record's release and every copy that holds it. */
						placed.length = 1;
						placed[0] = release;
						for (const copy of copies)
							if (copy.id !== release.id && areas.has(copy, code))
								placed.push(copy);
						if (
							nameField !== undefined &&
							record.name !== undefined
						)
							for (const at of placed)
								onName?.(at, code, record.name);
						if (code !== record.code)
							onKey?.(release, code, record.code);
						if (index === 0 && config.election)
							contests.push({
								release,
								code,
								...(record.contest
									? { contest: record.contest }
									: {}),
								...(record.elected
									? { elected: record.elected }
									: {}),
							});
						for (const parent of parents) {
							const found = record.parents?.[parent.code];
							if (
								found === undefined ||
								(found === null && parent.nullable)
							)
								continue;
							if (
								!found ||
								(parent.name !== undefined &&
									typeof found.name !== "string")
							)
								throw new Error(
									`${context}: record ${code} has no ${[parent.code, parent.name].filter(Boolean).join(" and ")}`,
								);
							let candidates = parentReleases.get(parent);
							if (!candidates) {
								candidates = heldOf(
									[parent.release, ...(parent.alsoIn ?? [])],
									context,
								);
								parentReleases.set(parent, candidates);
							}
							const parentRelease = candidates.find((candidate) =>
								areas.has(candidate, found.code),
							);
							if (!parentRelease)
								throw new Error(
									`${context}: ${parent.code} ${found.code} is in no listed release`,
								);
							if (found.name !== undefined)
								onName?.(parentRelease, found.code, found.name);
							onRelation?.({
								relation: parent.relation ?? "parent",
								period: topPeriod.label,
								child: { release, code },
								parent: {
									release: parentRelease,
									code: found.code,
								},
							});
						}
						for (const value of record.values) {
							let byMembers = seriesByMeasure.get(value.measure);
							if (!byMembers) {
								if (!measures.has(value.measure))
									throw new Error(
										`${context}: ${value.measure} is not a declared measure`,
									);
								byMembers = new Map();
								seriesByMeasure.set(value.measure, byMembers);
							}
							const memberKey =
								value.members === undefined
									? undefined
									: JSON.stringify(value.members);
							let series = byMembers.get(memberKey);
							if (!series) {
								const entries = Object.entries(
									value.members ?? {},
								);
								const fits = shapes.some(
									(shape) =>
										shape.measure === value.measure &&
										shape.slugs.size === entries.length &&
										entries.every(([slug]) =>
											shape.slugs.has(slug),
										),
								);
								if (!fits)
									throw new Error(
										`${context}: ${value.measure} on ${entries.map(([slug]) => slug).join(", ") || "no dimension"} fits none of the declared fields`,
									);
								const members: Record<string, string> = {};
								for (const [slug, key] of entries) {
									if (!dimensions.has(slug))
										throw new Error(
											`${type}: ${slug} is not a declared dimension`,
										);
									const codes = declared.get(slug);
									if (codes && !codes.has(key))
										throw new Error(
											`${context}: ${key} is not a declared ${slug}`,
										);
									onMember?.(slug, key);
									members[slug] =
										codes?.get(key) ?? memberCode(key);
								}
								series = { members, identities: new Map() };
								byMembers.set(memberKey, series);
							}
							if (value.value === null) continue;
							for (const at of placed) {
								let identity = series.identities.get(at);
								if (identity === undefined) {
									identity = statisticsSeriesIdentity(
										value.measure,
										at,
										series.members,
									);
									series.identities.set(at, identity);
								}
								yield {
									seriesIdentity: identity,
									measure: value.measure,
									members: series.members,
									release: at,
									code,
									period: value.period ?? topPeriod,
									value: value.value,
									lower: value.lower,
									upper: value.upper,
									status: value.status,
								};
							}
						}
					}
				}
				if (config.election) {
					onElection?.({
						label: part.key,
						kind: config.election.kind,
						date: config.election.date(part.key, header),
						release: heldOf(
							releasesOf(sets[0]!, header),
							context,
						)[0]!,
						contests,
					});
				}
				for (const link of config.headerRelationships ?? []) {
					const links = part.relationships?.[link.field];
					if (!links)
						throw new Error(`${context} has no ${link.field}`);
					const [childRelease] = heldOf([link.child], context);
					const [parentRelease] = heldOf([link.parent], context);
					for (const [child, parentKey] of Object.entries(links))
						onRelation?.({
							relation: link.relation ?? "parent",
							period: topPeriod.label,
							child: { release: childRelease!, code: child },
							parent: {
								release: parentRelease!,
								code: codeOf(parentKey),
							},
						});
				}
			}
		}
		return assembleStatistics(config, entry, walk, options);
	};
}
