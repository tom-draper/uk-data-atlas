import type { DatabaseSync } from "@uk-data-atlas/atlas-db";
import { seriesKey as canonicalSeriesKey } from "./atlasStatistics.ts";
import {
	periods,
	type DeclaredDataset,
	type DeclaredHeader,
	type DeclaredRecords,
	type DeclaredRelease,
	type Json,
} from "@uk-data-atlas/datasets";

import type {
	AreaIndex,
	AreaRelease,
	CandidacyColumn,
	ContestColumn,
	StatisticsDataset,
	StatisticsElection,
	AreaRelationship,
	StatisticsDimension,
	StatisticsObservation,
	StatisticsPeriod,
	StatisticsSeries,
	StatusSlug,
} from "./atlasStatistics.ts";

export * from "@uk-data-atlas/datasets";

/**
 * A compiled dataset JSON described as configuration and read into statistics
 * rows. The JSON is `{ [key]: { ...header, data: { [code]: record } } }`, as
 * every catalogue compiler writes it. Each number in a record must be claimed
 * by a field (as a value or an interval bound) or named as derived, so a new
 * field in the compiler output fails the build instead of going missing.
 *
 * The rows hold the same values, checked by count once written. The payload
 * the website reads is generated back from them (`declaredPayload.ts`) and the
 * build checks it against the compiled JSON by value.
 */

export type DeclaredManifestEntry = {
	output: string;
	fingerprint: string;
	source: unknown;
};

const calendarYear = (key: string, context: string) => {
	if (!/^\d{4}$/.test(key))
		throw new Error(`${context}: ${key} is not a year; declare its period`);
	return periods.year(Number(key));
};

export const memberCode = (key: string) =>
	key
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

type Segment = { literal: string } | { binding: string };
const parsePath = (path: string): Segment[] =>
	path.split(".").map((part) => {
		const match = /^\{([a-z0-9-]+)\}$/.exec(part);
		return match ? { binding: match[1] } : { literal: part };
	});

type Match = { node: Json; path: string[]; bound: string[] };

/**
 * Every node a pattern reaches, with the keys its bindings took in order. A
 * binding over declared members only visits those keys.
 */
function* expand(
	node: Json,
	segments: readonly Segment[],
	keys: (binding: string) => ReadonlySet<string> | undefined,
	index = 0,
	path: string[] = [],
	bound: string[] = [],
): Generator<Match> {
	if (index === segments.length) {
		yield { node, path, bound };
		return;
	}
	if (node === null || typeof node !== "object") return;
	const segment = segments[index];
	if ("literal" in segment) {
		const child = (node as Record<string, Json>)[segment.literal];
		if (child !== undefined)
			yield* expand(
				child,
				segments,
				keys,
				index + 1,
				[...path, segment.literal],
				bound,
			);
		return;
	}
	const allowed = keys(segment.binding);
	for (const [key, child] of Object.entries(node))
		if (!allowed || allowed.has(key))
			yield* expand(
				child,
				segments,
				keys,
				index + 1,
				[...path, key],
				[...bound, key],
			);
}

const follow = (node: Json, path: readonly string[]): Json | undefined => {
	let current: Json | undefined = node;
	for (const key of path) {
		if (current === null || typeof current !== "object") return undefined;
		current = (current as Record<string, Json>)[key];
	}
	return current;
};

/** Substitute bound keys, in order, into a pattern with the same bindings. */
const fill = (segments: readonly Segment[], bound: readonly string[]) => {
	let next = 0;
	return segments.map((segment) =>
		"literal" in segment ? segment.literal : bound[next++],
	);
};

const sameShape = (pattern: readonly Segment[], path: readonly string[]) =>
	pattern.length === path.length &&
	pattern.every(
		(segment, index) =>
			"binding" in segment || segment.literal === path[index],
	);

function* numbers(
	node: Json,
	path: string[] = [],
): Generator<[path: string[], value: number]> {
	if (typeof node === "number") yield [path, node];
	else if (node !== null && typeof node === "object")
		for (const [key, child] of Object.entries(node))
			yield* numbers(child, [...path, key]);
}

type Raw = {
	/** Identity shared by direct rows on the same series. */
	seriesIdentity?: string;
	/** Where the value and its bounds sit in the record, when read from JSON. */
	paths?: {
		value: string[];
		lower?: string[];
		upper?: string[];
		status?: string[];
	};
	measure: string;
	members: Record<string, string>;
	release: AreaRelease;
	code: string;
	period: StatisticsPeriod;
	value: number;
	lower?: number;
	upper?: number;
	status?: StatusSlug;
	/** The JSON each status is written as, when a record path holds it. */
	statuses?: Partial<Record<StatusSlug, Json>>;
};

export const statisticsSeriesIdentity = (
	measure: string,
	release: AreaRelease,
	members: Record<string, string>,
) =>
	JSON.stringify([
		measure,
		release.geography,
		release.id,
		Object.entries(members).sort(([a], [b]) =>
			a < b ? -1 : a > b ? 1 : 0,
		),
	]);

const sourceText = (
	source: unknown,
	key: string,
	type: string,
	required = true,
) => {
	const value =
		typeof source === "object" && source !== null
			? (source as Record<string, unknown>)[key]
			: undefined;
	if (typeof value === "string") return value;
	if (value === undefined && !required) return undefined;
	throw new Error(`${type} manifest source has no ${key}`);
};

export type StatisticsAssemblyOptions = {
	/** The writer enforces a unique series, area and period key on every row. */
	writerChecksObservationKeys?: boolean;
	/** Retain observations from the planning pass for the writer. */
	recordObservations?: (dataset: string) => {
		write(observation: StatisticsObservation): void;
		finish(): () => Iterable<StatisticsObservation>;
	};
};

/**
 * Statistics rows for a compiled dataset. Without a recorder, read the file
 * again to stream observations so the parsed JSON need not stay in memory.
 */
export function declaredStatistics(
	config: DeclaredDataset,
	read: () => string,
	entry: DeclaredManifestEntry,
	options?: StatisticsAssemblyOptions,
): (areas: AreaIndex) => StatisticsDataset {
	const type = config.type;
	const nameOf = (from: string, header: DeclaredHeader) =>
		typeof config.name === "string"
			? config.name
			: typeof config.name === "function"
				? config.name(header)
				: config.name?.[from];
	const recordSets: DeclaredRecords[] = config.records ?? [
		{
			from: "data",
			release: config.release,
			alsoIn: config.alsoIn,
			copyTo: config.copyTo,
		},
	];
	const derivedPatterns = Object.keys(config.derived ?? {});
	const derived = derivedPatterns.map(parsePath);
	const dimensionSlugs = new Set(
		(config.dimensions ?? []).map((dimension) => dimension.slug),
	);
	const declaredMembers = declaredMemberCodes(config);

	const declaredKeys = new Map(
		[...declaredMembers].map(([slug, members]) => [
			slug,
			new Set(members.keys()),
		]),
	);
	const keysFor = (binding: string) => declaredKeys.get(binding);

	/** The text columns of a record's contest and elected candidate. */
	const electionText = (
		record: { [key: string]: Json },
		context: string,
		code: string,
		header: DeclaredHeader,
		recordKey: string,
	) => {
		const read = <Column extends string>(
			paths: Partial<Record<Column, string>> | undefined,
		) => {
			const found: Partial<Record<Column, string | null>> = {};
			let any = false;
			for (const [column, path] of Object.entries(paths ?? {}) as [
				Column,
				string,
			][]) {
				const value = follow(record, path.split("."));
				if (value === undefined) continue;
				if (value !== null && typeof value !== "string")
					throw new Error(
						`${context}: ${path} in ${code} is not text`,
					);
				found[column] = value;
				any = true;
			}
			return any ? found : undefined;
		};
		if (!config.election) return {};
		let contest = read(config.election.contest);
		const { results } = config.election;
		if (results !== undefined) {
			const winners = header[results];
			const winner =
				winners !== null &&
				typeof winners === "object" &&
				!Array.isArray(winners)
					? winners[recordKey]
					: undefined;
			if (winner !== undefined) {
				if (typeof winner !== "string")
					throw new Error(
						`${context}: ${results}.${recordKey} is not a party`,
					);
				contest = { ...contest, winner };
			}
		}
		const elected = read(config.election.elected);
		return {
			...(contest ? { contest } : {}),
			...(elected ? { elected } : {}),
		};
	};
	return (areas) => {
		/**
		 * The listed releases the atlas holds, in order. A year it holds no
		 * release for is skipped, so a dataset can name its true year and
		 * move onto that release once it is added.
		 */
		const held = (releases: DeclaredRelease[], context: string) => {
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
		/** A record set's releases for a part: its own, then its fallbacks. */
		const listed = (set: DeclaredRecords, header: DeclaredHeader) => [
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

		/** Every observation in the file, in file order. */
		function* walk(
			onMember?: (
				dimension: string,
				key: string,
				parent?: string,
			) => void,
			onName?: (release: AreaRelease, code: string, name: string) => void,
			onKey?: (release: AreaRelease, code: string, key: string) => void,
			onRelation?: (relation: {
				relation: AreaRelationship;
				period: string;
				child: { release: AreaRelease; code: string };
				parent: { release: AreaRelease; code: string };
			}) => void,
			onElection?: (election: {
				label: string;
				kind: "general" | "local";
				date: string;
				release: AreaRelease;
				contests: {
					release: AreaRelease;
					code: string;
					contest?: Partial<Record<ContestColumn, string | null>>;
					elected?: Partial<Record<CandidacyColumn, string | null>>;
				}[];
			}) => void,
		): Generator<Raw> {
			const file: Record<string, DeclaredHeader> = JSON.parse(read());
			for (const [key, header] of Object.entries(file)) {
				const context = `${type} ${key}`;
				const topPeriod = config.period
					? config.period(key, header)
					: calendarYear(key, context);
				const fields = (
					typeof config.fields === "function"
						? config.fields(key, header)
						: config.fields
				).map((field) => ({
					...field,
					segments: parsePath(field.path),
					lowerSegments:
						field.lower === undefined
							? undefined
							: parsePath(field.lower),
					upperSegments:
						field.upper === undefined
							? undefined
							: parsePath(field.upper),
					statusSegments:
						field.status === undefined
							? undefined
							: parsePath(field.status.path),
				}));
				const areaLists = new Map<
					string,
					StatisticsElection["contests"]
				>();
				for (const set of recordSets) {
					const records = header[set.from];
					if (
						records === null ||
						typeof records !== "object" ||
						Array.isArray(records)
					)
						throw new Error(
							`${context} has no ${set.from} records`,
						);
					const candidates = held(listed(set, header), context);
					const copies = (set.copyTo ?? []).flatMap((copy) => {
						const match = areas.find(copy.geography, copy.year);
						return match ? [match] : [];
					});
					const order: StatisticsElection["contests"] = [];
					if (onElection) areaLists.set(set.from, order);
					for (const [recordKey, record] of Object.entries(records)) {
						const code =
							typeof config.keys === "function"
								? config.keys(recordKey, header)
								: (config.keys?.[recordKey] ?? recordKey);
						const release = candidates.find((candidate) =>
							areas.has(candidate, code),
						);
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
						if (
							record === null ||
							typeof record !== "object" ||
							Array.isArray(record)
						)
							throw new Error(
								`${context}: record ${code} is not an object`,
							);
						/** The record's release and every copy that holds it. */
						const placed = [
							release,
							...copies.filter(
								(copy) =>
									copy.id !== release.id &&
									areas.has(copy, code),
							),
						];
						const nameField = nameOf(set.from, header);
						if (nameField !== undefined && onName) {
							const name = record[nameField];
							if (typeof name !== "string")
								throw new Error(
									`${context}: record ${code} has no ${nameField}`,
								);
							for (const at of placed) onName(at, code, name);
						}
						const parents = (config.parents ?? []).map((parent) => {
							if (
								!(parent.sets ?? [recordSets[0].from]).includes(
									set.from,
								)
							)
								return undefined;
							const parentCode = follow(
								record,
								parent.code.split("."),
							);
							const parentName =
								parent.name === undefined
									? undefined
									: follow(record, parent.name.split("."));
							if (
								(parentCode === undefined &&
									parentName === undefined) ||
								(parent.nullable &&
									parentCode === null &&
									(parentName ?? null) === null)
							)
								return undefined;
							if (
								typeof parentCode !== "string" ||
								(parent.name !== undefined &&
									typeof parentName !== "string")
							)
								throw new Error(
									`${context}: record ${code} has no ${[parent.code, parent.name].filter(Boolean).join(" and ")}`,
								);
							const parentRelease = held(
								[parent.release, ...(parent.alsoIn ?? [])],
								context,
							).find((candidate) =>
								areas.has(candidate, parentCode),
							);
							if (!parentRelease)
								throw new Error(
									`${context}: ${parent.code} ${parentCode} is in no listed release`,
								);
							if (typeof parentName === "string")
								onName?.(parentRelease, parentCode, parentName);
							return { release: parentRelease, code: parentCode };
						});
						for (const [index, found] of parents.entries())
							if (found)
								onRelation?.({
									relation:
										config.parents![index].relation ??
										"parent",
									period: topPeriod.label,
									child: { release, code },
									parent: found,
								});
						if (recordKey !== code)
							onKey?.(release, code, recordKey);
						if (onElection)
							order.push({
								release,
								code,
								...electionText(
									record,
									context,
									code,
									header,
									recordKey,
								),
							});
						const claimed = new Set<string>();
						for (const field of fields) {
							for (const { node, path, bound } of expand(
								record,
								field.segments,
								keysFor,
							)) {
								claimed.add(path.join("\0"));
								if (node === null) continue;
								if (typeof node !== "number")
									throw new Error(
										`${context}: ${path.join(".")} in ${code} is not a number`,
									);
								const members = { ...field.members };
								let period = field.at ?? topPeriod;
								let parent: Record<string, string> = {};
								let next = 0;
								for (const segment of field.segments) {
									if (!("binding" in segment)) continue;
									const value = bound[next++];
									if (segment.binding === "period") {
										period = field.period
											? field.period(value, header)
											: calendarYear(value, context);
										continue;
									}
									if (!dimensionSlugs.has(segment.binding))
										throw new Error(
											`${type}: ${field.path} binds undeclared dimension ${segment.binding}`,
										);
									const declared = declaredMembers.get(
										segment.binding,
									);
									const memberKey = value;
									if (declared && !declared.has(memberKey))
										throw new Error(
											`${context}: ${memberKey} is not a declared ${segment.binding}`,
										);
									onMember?.(
										segment.binding,
										memberKey,
										parent[segment.binding],
									);
									parent = {
										...parent,
										[segment.binding]: memberKey,
									};
									members[segment.binding] =
										declared?.get(memberKey) ??
										memberCode(memberKey);
								}
								const paths: Raw["paths"] = { value: path };
								const boundValue = (
									segments: readonly Segment[] | undefined,
									which: "lower" | "upper",
								) => {
									if (!segments) return undefined;
									const target = fill(segments, bound);
									claimed.add(target.join("\0"));
									const value = follow(record, target);
									if (value === undefined || value === null)
										return undefined;
									if (typeof value !== "number")
										throw new Error(
											`${context}: ${target.join(".")} in ${code} is not a number`,
										);
									paths[which] = target;
									return value;
								};
								const statusOf = () => {
									if (field.statusOfAll)
										return { status: field.statusOfAll };
									if (!field.status) return {};
									const target = fill(
										field.statusSegments!,
										bound,
									);
									const node = JSON.stringify(
										follow(record, target) ?? null,
									);
									const found = Object.entries(
										field.status.values,
									).find(
										([, value]) =>
											JSON.stringify(value) === node,
									);
									if (!found)
										throw new Error(
											`${context}: ${target.join(".")} in ${code} is ${node}, no listed status`,
										);
									paths.status = target;
									return {
										statuses: field.status.values,
										...(found[0] === "observed"
											? {}
											: {
													status: found[0] as StatusSlug,
												}),
									};
								};
								const raw: Raw = {
									paths,
									measure: field.measure,
									members,
									release,
									code,
									period,
									value: node,
									lower: boundValue(
										field.lowerSegments,
										"lower",
									),
									upper: boundValue(
										field.upperSegments,
										"upper",
									),
									...statusOf(),
								};
								for (const at of placed)
									yield { ...raw, release: at };
							}
						}
						for (const [path] of numbers(record)) {
							if (claimed.has(path.join("\0"))) continue;
							if (
								derived.some((pattern) =>
									sameShape(pattern, path),
								)
							)
								continue;
							throw new Error(
								`${context}: ${path.join(".")} in ${code} is not mapped or declared derived`,
							);
						}
					}
				}
				for (const link of config.headerRelationships ?? []) {
					const links = header[link.field];
					if (links === null || typeof links !== "object")
						throw new Error(`${context} has no ${link.field}`);
					const [childRelease] = held([link.child], context);
					const [parentRelease] = held([link.parent], context);
					for (const [child, parentKey] of Object.entries(links)) {
						if (typeof parentKey !== "string")
							throw new Error(
								`${context}: ${link.field}.${child} is not a key`,
							);
						const parent =
							typeof config.keys === "function"
								? config.keys(parentKey, header)
								: (config.keys?.[parentKey] ?? parentKey);
						onRelation?.({
							relation: link.relation ?? "parent",
							period: topPeriod.label,
							child: { release: childRelease, code: child },
							parent: { release: parentRelease, code: parent },
						});
					}
				}
				if (onElection && config.election) {
					const first = recordSets[0];
					onElection({
						label: key,
						kind: config.election.kind,
						date: config.election.date(key, header),
						release: held(listed(first, header), context)[0],
						contests: areaLists.get(first.from)!,
					});
				}
			}
		}

		return assembleStatistics(config, entry, walk, options);
	};
}

/** Every observation of a dataset in source order, naming what it finds. */
type Walk = (
	onMember?: (dimension: string, key: string, parent?: string) => void,
	onName?: (release: AreaRelease, code: string, name: string) => void,
	onKey?: (release: AreaRelease, code: string, key: string) => void,
	onRelation?: (relation: {
		relation: AreaRelationship;
		period: string;
		child: { release: AreaRelease; code: string };
		parent: { release: AreaRelease; code: string };
	}) => void,
	onElection?: (election: StatisticsElection) => void,
) => Generator<Raw>;

/** The codes of each dimension's declared members, by member key. */
export const declaredMemberCodes = (config: DeclaredDataset) =>
	new Map(
		(config.dimensions ?? [])
			.filter((dimension) => dimension.members)
			.map((dimension) => [
				dimension.slug,
				new Map(
					dimension.members!.map((member) => [
						member.key,
						member.code ?? memberCode(member.key),
					]),
				),
			]),
	);

const observationOf = (series: number, raw: Raw): StatisticsObservation => ({
	series,
	code: raw.code,
	period: raw.period.label,
	value: raw.value,
	...(raw.lower !== undefined && { lower: raw.lower }),
	...(raw.upper !== undefined && { upper: raw.upper }),
	...(raw.status !== undefined && { status: raw.status }),
});

/**
 * The statistics rows of a dataset from a walk of its values: the series,
 * periods, dimensions and names it finds, and a pass that streams its
 * observations. Both the compiled JSON and a source read directly come
 * through here, so they are written by one rule.
 */
export function assembleStatistics(
	config: DeclaredDataset,
	entry: DeclaredManifestEntry,
	walk: Walk,
	{
		writerChecksObservationKeys = false,
		recordObservations,
	}: StatisticsAssemblyOptions = {},
): StatisticsDataset {
	const type = config.type;
	const declaredMembers = declaredMemberCodes(config);
	const declaredParents = new Map(
		(config.dimensions ?? []).flatMap((dimension) =>
			(dimension.members ?? [])
				.filter((member) => member.parent !== undefined)
				.map((member) => [
					`${dimension.slug}\0${member.key}`,
					member.parent!,
				]),
		),
	);
	const seriesKey = (raw: Raw) =>
		raw.seriesIdentity ??
		statisticsSeriesIdentity(raw.measure, raw.release, raw.members);

	// Plan: series, periods, members and names, in first-seen order.
	const series: StatisticsSeries[] = [];
	const seriesIndex = new Map<string, number>();
	const periodList = new Map<string, StatisticsPeriod>();
	const periodJson = new Map<string, string>();
	const discovered = new Map<string, Map<string, string | undefined>>();
	const names = new Map<
		string,
		{ release: AreaRelease; code: string; name: string }
	>();
	const keys = new Map<
		string,
		{ release: AreaRelease; code: string; key: string }
	>();
	const elections: StatisticsElection[] = [];
	const related = new Map<
		string,
		{
			relation: AreaRelationship;
			period: string;
			child: { release: AreaRelease; code: string };
			parent: { release: AreaRelease; code: string };
		}
	>();
	const seen: Map<string, Set<string>>[] | undefined =
		writerChecksObservationKeys ? undefined : [];
	const recorder = recordObservations?.(entry.output);
	let count = 0;
	for (const raw of walk(
		(dimension, key, parent) => {
			let members = discovered.get(dimension);
			if (!members) {
				members = new Map();
				discovered.set(dimension, members);
			}
			if (!members.has(key)) members.set(key, parent);
			else if (members.get(key) !== parent)
				throw new Error(`${type}: ${dimension} ${key} has two parents`);
		},
		(release, code, name) => {
			const key = `${release.id}\0${code}`;
			const known = names.get(key);
			if (!known) names.set(key, { release, code, name });
			else if (known.name !== name)
				throw new Error(
					`${type}: ${code} is named ${known.name} and ${name}`,
				);
		},
		(release, code, key) => {
			const known = keys.get(`${release.id}\0${code}`);
			if (known === undefined)
				keys.set(`${release.id}\0${code}`, { release, code, key });
			else if (known.key !== key)
				throw new Error(
					`${type}: ${code} is keyed ${known.key} and ${key}`,
				);
		},
		(relation) => {
			const key = JSON.stringify([
				relation.relation,
				relation.period,
				relation.child.release.id,
				relation.child.code,
				relation.parent.release.id,
				relation.parent.code,
			]);
			if (!related.has(key)) related.set(key, relation);
		},
		(election) => elections.push(election),
	)) {
		const key = seriesKey(raw);
		let index = seriesIndex.get(key);
		if (index === undefined) {
			index = series.length;
			seriesIndex.set(key, index);
			series.push({
				measure: raw.measure,
				release: raw.release,
				...(Object.keys(raw.members).length
					? { members: raw.members }
					: {}),
			});
		}
		const label = raw.period.label;
		const known = periodList.get(label);
		if (!known) periodList.set(label, raw.period);
		else if (known !== raw.period) {
			let expected = periodJson.get(label);
			if (expected === undefined) {
				expected = JSON.stringify(known);
				periodJson.set(label, expected);
			}
			if (expected !== JSON.stringify(raw.period))
				throw new Error(
					`${type}: period ${label} declared twice differently`,
				);
		}
		if (seen) {
			const byPeriod = (seen[index] ??= new Map());
			let codes = byPeriod.get(label);
			if (!codes) byPeriod.set(label, (codes = new Set()));
			if (codes.has(raw.code))
				throw new Error(
					`${type}: two values for ${raw.measure} in ${raw.code} for ${raw.period.label}`,
				);
			codes.add(raw.code);
		}
		recorder?.write(observationOf(index, raw));
		count++;
	}
	const recorded = recorder?.finish();
	if (seen) seen.length = 0;

	const dimensions: StatisticsDimension[] = (config.dimensions ?? []).map(
		(dimension) => {
			const found = discovered.get(dimension.slug) ?? new Map();
			const label = new Map(
				(dimension.members ?? []).map((member) => [
					member.key,
					member.label ?? member.key,
				]),
			);
			const keys = dimension.members
				? dimension.members.map((member) => member.key)
				: [...found.keys()];
			const code = (key: string) =>
				declaredMembers.get(dimension.slug)?.get(key) ??
				memberCode(key);
			return {
				slug: dimension.slug,
				label: dimension.label,
				members: keys.map((key) => {
					const parent =
						declaredParents.get(`${dimension.slug}\0${key}`) ??
						found.get(key);
					return {
						code: code(key),
						label: label.get(key) ?? key,
						...(parent === undefined
							? {}
							: { parent: code(parent) }),
					};
				}),
			};
		},
	);

	return {
		slug: entry.output,
		topic: config.topic,
		...(config.related ? { related: config.related } : {}),
		title: sourceText(entry.source, "name", type)!,
		description: sourceText(entry.source, "description", type)!,
		source: {
			publisher: sourceText(entry.source, "source", type)!,
			url: sourceText(entry.source, "sourceUrl", type, false),
			licence: sourceText(entry.source, "licence", type)!,
			licenceUrl: sourceText(entry.source, "licenceUrl", type, false),
		},
		fingerprint: entry.fingerprint,
		measures: config.measures,
		dimensions,
		periods: [...periodList.values()],
		series,
		observations:
			recorded ??
			function* (): Generator<StatisticsObservation> {
				for (const raw of walk())
					yield observationOf(seriesIndex.get(seriesKey(raw))!, raw);
			},
		areaNames: () => names.values(),
		areaKeys: () => keys.values(),
		...(config.keyScheme ? { keyScheme: config.keyScheme } : {}),
		relationships: () => related.values(),
		elections: () => elections,
		...(config.election?.parties
			? { parties: config.election.parties }
			: {}),
		...(config.election?.areas
			? { contestAreas: config.election.areas }
			: {}),
		verify(database: DatabaseSync) {
			const row = database
				.prepare(
					"SELECT count(*) AS n FROM observation o JOIN series s ON s.method = 'published' AND s.id = o.series_id WHERE s.key IN (SELECT value FROM json_each(?))",
				)
				.get(
					JSON.stringify(
						series.map((item) =>
							canonicalSeriesKey(entry.output, item),
						),
					),
				);
			if (Number(row?.n) !== count)
				throw new Error(
					`${type}: ${Number(row?.n)} observation rows for ${count} values`,
				);
		},
	};
}
