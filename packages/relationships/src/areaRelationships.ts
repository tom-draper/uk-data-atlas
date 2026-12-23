import type { CrosswalkArtifact } from "./crosswalkTypes.ts";
import type {
	CrosswalkMethod,
	CrosswalkQuality,
	CrosswalkWeighting,
} from "./crosswalkInventory.ts";
import { areaKey, releaseKey } from "@uk-data-atlas/geography";
import {
	selectCrosswalks,
	type CrosswalkAreaEdge,
	type CrosswalkDescription,
	type CrosswalkEdges,
	type CrosswalkHeader,
	type CrosswalkLookup,
} from "./translation.ts";

export type AreaRelation =
	| "within"
	| "contains"
	| "successor"
	| "predecessor"
	| "split-from"
	| "merged-from"
	| "equivalent-to"
	| "overlaps";

export type AreaOverlap = {
	areaM2: number;
	/** Overlap as a share of this area. */
	shareOfArea: number;
	/** Overlap as a share of the counterpart area. */
	shareOfCounterpart: number;
};

export type AreaRelationship = {
	relation: AreaRelation;
	counterpart: {
		id: string;
		geography: string;
		boundaryRelease: string;
		code: string;
		labels: string[];
	};
	crosswalk: {
		id: string;
		method: CrosswalkMethod;
		quality: CrosswalkQuality;
		weighting: CrosswalkWeighting;
	};
	overlap?: AreaOverlap;
};

export type AreaRelationshipIndex = Map<string, AreaRelationship[]>;

const areaId = (geography: string, boundaryRelease: string, code: string) =>
	areaKey(geography, boundaryRelease, code);

/**
 * Methods that apportion one area across another by measured or postcode
 * overlap. They state where an area lies, not what it became, so they never
 * carry lineage.
 */
const isOverlapMethod = (method: CrosswalkArtifact["method"]): boolean =>
	method === "area-overlap" ||
	method === "population-overlap" ||
	method === "postcode-overlap" ||
	method === "postcode-area-overlap";

const relationFor = (
	{ method, relationshipPurpose }: CrosswalkDescription,
	target: CrosswalkTarget,
	direction: "from" | "to",
	cardinality: { sourceTargetCount: number; targetSourceCount: number },
): AreaRelation => {
	// A best fit claims containment only for a child it measured within its
	// parent; one that straddles lies mostly there, which is an overlap.
	if (method === "best-fit")
		return "relation" in target && target.relation === "within"
			? direction === "from"
				? "within"
				: "contains"
			: "overlaps";
	// An official lookup declared as membership, such as district to region,
	// states belonging, not succession.
	if (
		method === "clean-containment" ||
		method === "geometric-containment" ||
		relationshipPurpose === "membership"
	) {
		return direction === "from" ? "within" : "contains";
	}
	if (isOverlapMethod(method)) return "overlaps";
	// Extent continuity is the only published evidence that two successive
	// identities have the same extent, so it earns a stronger relation than a
	// same code or a one-to-one official correspondence.
	if (method === "extent-continuity") return "equivalent-to";
	if (direction === "from") return "successor";
	if (
		cardinality.sourceTargetCount > 1 &&
		cardinality.targetSourceCount === 1
	)
		return "split-from";
	if (
		cardinality.targetSourceCount > 1 &&
		cardinality.sourceTargetCount === 1
	)
		return "merged-from";
	return "predecessor";
};

const AREA_RELATIONS: AreaRelation[] = [
	"within",
	"contains",
	"successor",
	"predecessor",
	"split-from",
	"merged-from",
	"equivalent-to",
	"overlaps",
];

/**
 * Every relation a crosswalk can state of an area on one side of it, which
 * its header settles before any record is read. It follows `relationFor`
 * branch for branch: `from` is what a source is to its targets, and `to` what
 * a target is to its sources.
 */
export const relationsOf = (
	{
		method,
		relationshipPurpose,
	}: Pick<CrosswalkArtifact, "method" | "relationshipPurpose">,
	side: "from" | "to",
): readonly AreaRelation[] => {
	if (method === "best-fit")
		return side === "from"
			? ["within", "overlaps"]
			: ["contains", "overlaps"];
	if (
		method === "clean-containment" ||
		method === "geometric-containment" ||
		relationshipPurpose === "membership"
	)
		return side === "from" ? ["within"] : ["contains"];
	if (isOverlapMethod(method)) return ["overlaps"];
	if (method === "extent-continuity") return ["equivalent-to"];
	return side === "from"
		? ["successor"]
		: ["split-from", "merged-from", "predecessor"];
};

/** Edges that describe an area across boundary releases rather than membership. */
export const isLineageRelation = (relation: AreaRelation): boolean =>
	[
		"successor",
		"predecessor",
		"split-from",
		"merged-from",
		"equivalent-to",
	].includes(relation);

const overlapFor = (
	crosswalk: CrosswalkDescription,
	target: CrosswalkTarget,
	direction: "from" | "to",
): { overlap?: AreaOverlap } => {
	// Only an area overlap's shares are of area; a population overlap's are
	// of people, and are read from its crosswalk rather than restated here.
	if (crosswalk.method !== "area-overlap" || !("overlapAreaM2" in target))
		return {};
	const { overlapAreaM2, sourceShare, targetShare } =
		target as Required<CrosswalkAreaEdge>;
	return {
		overlap: {
			areaM2: overlapAreaM2,
			shareOfArea: direction === "from" ? sourceShare : targetShare,
			shareOfCounterpart:
				direction === "from" ? targetShare : sourceShare,
		},
	};
};

type CrosswalkRecord = CrosswalkArtifact["records"][number];
type CrosswalkTarget = CrosswalkRecord["targets"][number] | CrosswalkAreaEdge;
type Cardinality = { sourceTargetCount: number; targetSourceCount: number };

const metadataOf = (
	crosswalk: CrosswalkDescription,
): AreaRelationship["crosswalk"] => ({
	id: crosswalk.id,
	method: crosswalk.method,
	quality: crosswalk.quality,
	weighting: crosswalk.weighting,
});

/** What a record's source is to one of its targets. */
const sourceRelationship = (
	crosswalk: CrosswalkDescription,
	metadata: AreaRelationship["crosswalk"],
	target: CrosswalkTarget,
	targetId: string,
	cardinality: Cardinality,
): AreaRelationship => ({
	relation: relationFor(crosswalk, target, "from", cardinality),
	counterpart: {
		id: targetId,
		geography: crosswalk.to.geography,
		boundaryRelease: crosswalk.to.boundaryRelease,
		code: target.code,
		labels: target.labels,
	},
	crosswalk: metadata,
	...overlapFor(crosswalk, target, "from"),
});

/** What a record's target is to its source. */
const targetRelationship = (
	crosswalk: CrosswalkDescription,
	metadata: AreaRelationship["crosswalk"],
	source: { code: string; labels: string[] },
	target: CrosswalkTarget,
	sourceId: string,
	cardinality: Cardinality,
): AreaRelationship => ({
	relation: relationFor(crosswalk, target, "to", cardinality),
	counterpart: {
		id: sourceId,
		geography: crosswalk.from.geography,
		boundaryRelease: crosswalk.from.boundaryRelease,
		code: source.code,
		labels: source.labels,
	},
	crosswalk: metadata,
	...overlapFor(crosswalk, target, "to"),
});

const addRelationship = (
	index: AreaRelationshipIndex,
	area: string,
	relationship: AreaRelationship,
) => {
	const relationships = index.get(area) ?? [];
	relationships.push(relationship);
	index.set(area, relationships);
};

/** Add what one crosswalk says about each area on either side of it. */
const addCrosswalkRelationships = (
	index: AreaRelationshipIndex,
	crosswalk: CrosswalkArtifact,
) => {
	const sourceTargetCounts = new Map<string, number>();
	const targetSourceCounts = new Map<string, number>();
	for (const record of crosswalk.records) {
		const sourceId = areaId(
			crosswalk.from.geography,
			crosswalk.from.boundaryRelease,
			record.source.code,
		);
		sourceTargetCounts.set(sourceId, record.targets.length);
		for (const target of record.targets) {
			const targetId = areaId(
				crosswalk.to.geography,
				crosswalk.to.boundaryRelease,
				target.code,
			);
			targetSourceCounts.set(
				targetId,
				(targetSourceCounts.get(targetId) ?? 0) + 1,
			);
		}
	}
	const crosswalkMetadata = metadataOf(crosswalk);
	for (const record of crosswalk.records) {
		const sourceId = areaId(
			crosswalk.from.geography,
			crosswalk.from.boundaryRelease,
			record.source.code,
		);
		for (const target of record.targets) {
			const targetId = areaId(
				crosswalk.to.geography,
				crosswalk.to.boundaryRelease,
				target.code,
			);
			const cardinality = {
				sourceTargetCount: sourceTargetCounts.get(sourceId) ?? 0,
				targetSourceCount: targetSourceCounts.get(targetId) ?? 0,
			};
			addRelationship(
				index,
				sourceId,
				sourceRelationship(
					crosswalk,
					crosswalkMetadata,
					target,
					targetId,
					cardinality,
				),
			);
			addRelationship(
				index,
				targetId,
				targetRelationship(
					crosswalk,
					crosswalkMetadata,
					record.source,
					target,
					sourceId,
					cardinality,
				),
			);
		}
	}
};

const compareRelationships = (
	left: AreaRelationship,
	right: AreaRelationship,
) => {
	const relation = left.relation.localeCompare(right.relation);
	if (relation !== 0) return relation;
	const counterpart = left.counterpart.id.localeCompare(right.counterpart.id);
	return counterpart !== 0
		? counterpart
		: left.crosswalk.id.localeCompare(right.crosswalk.id);
};

export const createAreaRelationshipIndex = (
	crosswalks: Iterable<CrosswalkArtifact>,
): AreaRelationshipIndex => {
	const index: AreaRelationshipIndex = new Map();
	for (const crosswalk of crosswalks)
		addCrosswalkRelationships(index, crosswalk);
	for (const relationships of index.values())
		relationships.sort(compareRelationships);
	return index;
};

/** Where each code sits in a crosswalk's records, on either side. */
type CrosswalkPositions = Record<
	"from" | "to",
	Map<string, Array<[CrosswalkRecord, CrosswalkRecord["targets"][number]]>>
>;

const positionsIn = ({ records }: CrosswalkArtifact): CrosswalkPositions => {
	const positions: CrosswalkPositions = { from: new Map(), to: new Map() };
	for (const record of records)
		for (const target of record.targets)
			for (const [side, code] of [
				["from", record.source.code],
				["to", target.code],
			] as const) {
				const edges = positions[side].get(code);
				if (edges) edges.push([record, target]);
				else positions[side].set(code, [[record, target]]);
			}
	return positions;
};

/** The edges of crosswalks held as artifacts, for a lookup that has no others. */
const artifactEdges = (lookup: CrosswalkLookup): CrosswalkEdges => {
	const indexed = new WeakMap<CrosswalkArtifact, CrosswalkPositions>();
	const positionsOf = (id: string) => {
		const crosswalk = lookup.get(id)!;
		let positions = indexed.get(crosswalk);
		if (!positions)
			indexed.set(crosswalk, (positions = positionsIn(crosswalk)));
		return positions;
	};
	return {
		describe: (predicate) => selectCrosswalks(lookup, predicate),
		of(id, side, code) {
			const positions = positionsOf(id);
			return (positions[side].get(code) ?? []).map(
				([record, target]) => ({
					...target,
					...(side === "from"
						? {}
						: {
								code: record.source.code,
								labels: record.source.labels,
							}),
					sourceTargetCount: positions.from.get(record.source.code)!
						.length,
					targetSourceCount: positions.to.get(target.code)!.length,
				}),
			);
		},
		codes: (id, side) => [...positionsOf(id)[side].keys()],
	};
};

/**
 * Relationships kept across every area asked about, a few hundred bytes each.
 * A history walks the same areas repeatedly and pages of one list follow each
 * other, so recent lists are worth keeping; a list of more is not kept.
 */
const MAX_KEPT_RELATIONSHIPS = 20_000;

/**
 * The same relationships as `createAreaRelationshipIndex`, built an area at a
 * time. An area's relationships come only from the crosswalks that name its
 * release, and only their edges for that area are read. Nothing is kept of a
 * crosswalk: holding those of every release asked about once grew a server to
 * gigabytes. Each area's list is ordered as the eager index orders it.
 */
export class LazyAreaRelationshipIndex {
	private readonly kept = new Map<string, AreaRelationship[]>();
	private keptRelationships = 0;

	private readonly edges: CrosswalkEdges;
	private readonly maxKept: number;
	constructor(lookup: CrosswalkLookup, maxKept = MAX_KEPT_RELATIONSHIPS) {
		this.edges = lookup.edges ?? artifactEdges(lookup);
		this.maxKept = maxKept;
	}

	/**
	 * An area's relationships, or with `follow` only those of the relations
	 * it admits. A crosswalk's header says which relations it can state, so a
	 * filtered lookup reads only the crosswalks that could answer it. Which
	 * side of a crosswalk the area is on matters too: its parents are in the
	 * crosswalks it is a source of, and its children in those it is a target
	 * of.
	 */
	get(
		area: string,
		follow?: (relation: AreaRelation) => boolean,
	): AreaRelationship[] | undefined {
		let relationships = this.recall(area);
		if (relationships && follow)
			relationships = relationships.filter(({ relation }) =>
				follow(relation),
			);
		if (!relationships) {
			const admitted = follow && AREA_RELATIONS.filter(follow);
			const key = admitted ? `${area}\u0000${admitted.join(",")}` : area;
			relationships = admitted && this.recall(key);
			if (!relationships) {
				relationships = this.relationshipsOf(area, admitted);
				this.keep(key, relationships);
			}
		}
		return relationships.length > 0 ? relationships : undefined;
	}

	/** Relationships held, for a caller watching the bound. */
	stats() {
		return { areas: this.kept.size, relationships: this.keptRelationships };
	}

	private recall(key: string) {
		const relationships = this.kept.get(key);
		if (relationships) {
			this.kept.delete(key);
			this.kept.set(key, relationships);
		}
		return relationships;
	}

	/** An empty list counts as one, so unrelated areas are bounded too. */
	private keep(key: string, relationships: AreaRelationship[]) {
		const size = (list: AreaRelationship[]) => Math.max(1, list.length);
		if (size(relationships) > this.maxKept) return;
		this.kept.set(key, relationships);
		this.keptRelationships += size(relationships);
		for (const [oldest, list] of this.kept) {
			if (this.keptRelationships <= this.maxKept) break;
			this.kept.delete(oldest);
			this.keptRelationships -= size(list);
		}
	}

	/** Read from every crosswalk naming the area's release, or those that can state `admitted`. */
	private relationshipsOf(
		area: string,
		admitted?: AreaRelation[],
	): AreaRelationship[] {
		// An area key is geography/release/code; neither of the first two
		// holds a slash, and a code may.
		const [geography, boundaryRelease] = area.split("/", 2) as [
			string,
			string,
		];
		const code = area.slice(
			releaseKey(geography, boundaryRelease).length + 1,
		);
		const relationships: AreaRelationship[] = [];
		for (const { crosswalk, sides } of this.crosswalksFor(
			geography,
			boundaryRelease,
			admitted,
		)) {
			const metadata = metadataOf(crosswalk);
			for (const side of sides) {
				const other = crosswalk[side === "from" ? "to" : "from"];
				for (const edge of this.edges.of(crosswalk.id, side, code)) {
					const id = areaId(
						other.geography,
						other.boundaryRelease,
						edge.code,
					);
					const relationship =
						side === "from"
							? sourceRelationship(
									crosswalk,
									metadata,
									edge,
									id,
									edge,
								)
							: targetRelationship(
									crosswalk,
									metadata,
									edge,
									edge,
									id,
									edge,
								);
					if (!admitted || admitted.includes(relationship.relation))
						relationships.push(relationship);
				}
			}
		}
		return relationships.sort(compareRelationships);
	}

	/**
	 * The codes of a release's areas that `get` answers for, read without
	 * building a relationship for any of them.
	 */
	relatedCodes(geography: string, boundaryRelease: string): Set<string> {
		const codes = new Set<string>();
		for (const { crosswalk, sides } of this.crosswalksFor(
			geography,
			boundaryRelease,
		))
			for (const side of sides)
				for (const code of this.edges.codes(crosswalk.id, side))
					codes.add(code);
		return codes;
	}

	/**
	 * The crosswalks naming a release, in inventory order, with the sides
	 * naming it: all of them, or only those able to state one of the
	 * `admitted` relations.
	 */
	private crosswalksFor(
		geography: string,
		boundaryRelease: string,
		admitted?: AreaRelation[],
	) {
		const sidesOf = (header: CrosswalkHeader) =>
			(["from", "to"] as const).filter(
				(side) =>
					header[side].geography === geography &&
					header[side].boundaryRelease === boundaryRelease &&
					(!admitted ||
						relationsOf(header, side).some((relation) =>
							admitted.includes(relation),
						)),
			);
		return this.edges
			.describe((header) => sidesOf(header).length > 0)
			.map((crosswalk) => ({ crosswalk, sides: sidesOf(crosswalk) }));
	}
}
