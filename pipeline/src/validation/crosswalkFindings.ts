import { NORTHERN_IRELAND_REASON } from "../relationships/postcodeOverlap.ts";
import type { CrosswalkInventory } from "@uk-data-atlas/relationships";
import { reissuedSuccessor } from "@uk-data-atlas/relationships";
import { type Finding, sha256, listed, check } from "./findings.ts";
import type { ValidationInputs } from "./inputs.ts";
import { areaCodesOf } from "./sourceGeography.ts";

// Weights are published to six decimal places, so a record of n targets can
// miss 1 by up to n * 5e-7 through rounding alone.
const WEIGHT_SUM_TOLERANCE = 1e-5;

export const crosswalkFindings = (
	inputs: ValidationInputs,
	summary: CrosswalkInventory["crosswalks"][number],
): Finding[] => {
	const artifact = inputs.crosswalkArtifacts.get(summary.id);
	if (!artifact) {
		return [
			check(
				"artifact-integrity",
				false,
				`No artifact was read for ${summary.artifact}.`,
			),
		];
	}
	const { contentHash, ...content } = artifact;
	const sourceCodes = artifact.records.map((record) => record.source.code);
	const ordered = sourceCodes.every(
		(code, index) => index === 0 || sourceCodes[index - 1] < code,
	);
	const integrityProblems = [
		sha256(JSON.stringify(content)) === contentHash
			? undefined
			: "its content does not reproduce its hash",
		summary.contentHash === contentHash
			? undefined
			: "its hash differs from the crosswalk inventory",
		summary.recordCount === artifact.records.length
			? undefined
			: `the inventory lists ${summary.recordCount} records but it has ${artifact.records.length}`,
		ordered ? undefined : "its source codes are not unique and ordered",
	].filter((problem) => problem !== undefined);

	const endpointProblems = (["from", "to"] as const).flatMap((side) => {
		const validation = artifact.validation.endpoints[side];
		if (validation.status !== "verified")
			return [`${side}: ${validation.reason.replace(/\.$/, "")}`];
		const endpoint = artifact[side];
		const areas = inputs.areaArtifacts.find(
			(candidate) =>
				candidate.geography === endpoint.geography &&
				candidate.boundaryRelease === endpoint.boundaryRelease,
		);
		if (!areas) {
			return [
				`${side}: ${endpoint.geography}/${endpoint.boundaryRelease} is marked verified but has no compiled areas`,
			];
		}
		const known = areaCodesOf(areas);
		const missing = new Set<string>();
		if (side === "from") {
			for (const code of sourceCodes)
				if (!known.has(code)) missing.add(code);
		} else {
			for (const record of artifact.records)
				for (const target of record.targets)
					if (!known.has(target.code)) missing.add(target.code);
		}
		return missing.size === 0
			? []
			: [
					`${side}: ${missing.size} codes do not resolve (${listed([...missing], 5)})`,
				];
	});

	const conflicts = artifact.validation.sourceNameConflicts;
	const findings = [
		check(
			"artifact-integrity",
			integrityProblems.length === 0,
			`The artifact is inconsistent: ${integrityProblems.join("; ")}.`,
			{ recordCount: artifact.records.length },
		),
		check(
			"endpoints-verified",
			endpointProblems.length === 0,
			`${endpointProblems.join("; ")}.`,
		),
		check(
			"source-names-consistent",
			conflicts.length === 0,
			`The input gives more than one name for ${listed(
				conflicts.map(
					(conflict) =>
						`${conflict.code} (${conflict.names.join(" / ")})`,
				),
			)}.`,
		),
	];

	const withoutTargets = artifact.records
		.filter(
			(record) =>
				record.targets.length === 0 &&
				!(
					artifact.method === "postcode-overlap" &&
					record.source.code.startsWith("N")
				),
		)
		.map((record) => record.source.code);
	findings.push(
		check(
			"targets-present",
			withoutTargets.length === 0,
			`Sources without a target: ${listed(withoutTargets)}.`,
		),
	);

	if (
		artifact.method === "clean-containment" ||
		artifact.method === "geometric-containment" ||
		artifact.method === "best-fit"
	) {
		const multiParent = artifact.records
			.filter((record) => record.targets.length !== 1)
			.map((record) => record.source.code);
		findings.push(
			check(
				"single-parent",
				multiParent.length === 0,
				`Sources without exactly one parent: ${listed(multiParent)}.`,
			),
		);
	}

	if (
		artifact.method === "clean-containment" &&
		artifact.validation.geometryContainment?.status === "checked"
	) {
		const containment = artifact.validation.geometryContainment;
		const outside = containment.outsideToleranceAreas;
		findings.push(
			check(
				"containment-verified",
				outside.length === 0,
				`Source vertices lie more than ${containment.toleranceM} m outside their declared parents: ${listed(
					outside.map(
						({ code, parent, outsideM }) =>
							`${code} (${outsideM} m outside ${parent})`,
					),
				)}.`,
				{
					toleranceM: containment.toleranceM,
					sourceAreaCount: containment.sourceAreaCount,
					outsideToleranceAreaCount: outside.length,
					widestOutsideM: containment.widestOutsideM,
				},
			),
		);
	}

	if (
		artifact.method === "area-overlap" ||
		artifact.method === "population-overlap" ||
		artifact.method === "postcode-overlap" ||
		artifact.method === "postcode-area-overlap"
	) {
		const off: string[] = [];
		let maxDeviation = Number.NEGATIVE_INFINITY;
		const assess = (code: string, sum: number) => {
			const deviation = Math.abs(sum - 1);
			maxDeviation = Math.max(maxDeviation, deviation);
			if (deviation > WEIGHT_SUM_TOLERANCE) off.push(code);
		};
		if (artifact.method === "postcode-area-overlap") {
			for (const { source, targets } of artifact.records) {
				for (const basis of artifact.weighting.bases) {
					let sum = 0;
					let present = false;
					for (const { bases } of targets) {
						const weight = bases[basis];
						if (!weight) continue;
						sum += weight.weight;
						present = true;
					}
					if (present) assess(source.code, sum);
				}
			}
		} else {
			for (const { source, targets } of artifact.records) {
				// A postcode overlap's source with no people has no targets.
				if (
					artifact.method === "postcode-overlap" &&
					targets.length === 0
				)
					continue;
				let sum = 0;
				for (const { weight } of targets) sum += weight;
				assess(source.code, sum);
			}
		}
		findings.push(
			check(
				"weights-sum-to-one",
				maxDeviation <= WEIGHT_SUM_TOLERANCE,
				`Weights miss 1 by more than ${WEIGHT_SUM_TOLERANCE} for ${listed(off)}.`,
				{
					maxDeviation: Number(maxDeviation.toPrecision(3)),
					tolerance: WEIGHT_SUM_TOLERANCE,
				},
			),
		);
	}

	if (artifact.method === "geometric-containment") {
		// Recompute the claim from each published pair: a child belongs to its
		// parent only while what it leaves outside is no wider than a sliver.
		const { containment } = artifact.validation;
		const reaching = artifact.records
			.filter(
				(record) =>
					record.targets[0]!.outsideWidthM >=
					containment.sliverWidthM / 2,
			)
			.map(
				(record) =>
					`${record.source.code} (${record.targets[0]!.outsideWidthM} m)`,
			);
		findings.push(
			check(
				"containment-verified",
				reaching.length === 0 &&
					artifact.records.length === containment.childCount,
				[
					reaching.length > 0
						? `Children reaching more than ${containment.sliverWidthM / 2} m beyond their parent: ${listed(reaching)}.`
						: undefined,
					artifact.records.length === containment.childCount
						? undefined
						: `The release has ${containment.childCount} areas but ${artifact.records.length} are published.`,
				]
					.filter(Boolean)
					.join(" "),
				{
					sliverWidthM: containment.sliverWidthM,
					childCount: containment.childCount,
					widestOutsideM: containment.widestOutsideM,
					minimumContainedShare: containment.minimumContainedShare,
				},
			),
		);
	}

	if (artifact.method === "best-fit") {
		// Recompute each child's relation from its published pair, and check
		// every child of the release is placed.
		const { bestFit } = artifact.validation;
		const relationOf = (outsideWidthM: number) =>
			outsideWidthM < bestFit.sliverWidthM / 2
				? "within"
				: outsideWidthM < bestFit.sliverWidthM * 2
					? "indeterminate"
					: "straddles";
		const misstated = artifact.records
			.filter(
				(record) =>
					relationOf(record.targets[0]!.outsideWidthM) !==
					record.targets[0]!.relation,
			)
			.map((record) => record.source.code);
		findings.push(
			check(
				"best-fit-verified",
				misstated.length === 0 &&
					artifact.records.length === bestFit.childCount,
				[
					misstated.length > 0
						? `Children whose relation does not follow from what they leave outside: ${listed(misstated)}.`
						: undefined,
					artifact.records.length === bestFit.childCount
						? undefined
						: `The release has ${bestFit.childCount} areas but ${artifact.records.length} are published.`,
				]
					.filter(Boolean)
					.join(" "),
				{
					sliverWidthM: bestFit.sliverWidthM,
					childCount: bestFit.childCount,
					straddlingCount: bestFit.straddlingCount,
					minimumContainedShare: bestFit.minimumContainedShare,
				},
			),
		);
	}

	if (artifact.method === "population-overlap") {
		// Recompute each source's kept share from its published pairs, and
		// check every block's people are accounted for exactly once. Pairs
		// under a minimum share are not published, so then the published
		// shares must match each source's coverage, and the minimum is judged
		// on what the compiler measured before dropping them.
		const { population } = artifact.validation;
		const { minimumShare } = artifact.weighting;
		const shares = artifact.records.map(
			(record) =>
				[
					record.source.code,
					record.targets.reduce(
						(total, target) => total + target.sourceShare,
						0,
					),
					record.source.coverage,
				] as const,
		);
		const below = (
			minimumShare === undefined
				? shares.filter(
						([, coverage]) =>
							coverage + 5e-6 < population.minimumCoverage,
					)
				: [
						...shares.filter(
							([, published, coverage]) =>
								Math.abs(published - coverage) > 1e-5,
						),
						...(population.minimumSourceCoverage + 5e-6 <
						population.minimumCoverage
							? [
									[
										"measured",
										population.minimumSourceCoverage,
										0,
									] as const,
								]
							: []),
					]
		).map(([code, coverage]) => `${code} (${coverage.toFixed(4)})`);
		const accounted =
			population.assignedPopulation +
			population.sliverPopulation +
			population.outsidePopulation +
			population.unmeasuredBlocks.reduce(
				(total, block) => total + block.population,
				0,
			);
		// Each of the four totals is rounded to a whole person.
		const balanced = Math.abs(accounted - population.blockPopulation) <= 2;
		findings.push(
			check(
				"population-coverage",
				below.length === 0 && balanced,
				[
					below.length > 0
						? `Sources below ${population.minimumCoverage} of their population: ${listed(below)}.`
						: undefined,
					balanced
						? undefined
						: `Blocks hold ${population.blockPopulation} people but ${accounted} are accounted for.`,
				]
					.filter(Boolean)
					.join(" "),
				{
					minimumCoverage: population.minimumCoverage,
					minimumSourceCoverage: population.minimumSourceCoverage,
					blockPopulation: population.blockPopulation,
					sliverPopulation: population.sliverPopulation,
					outsidePopulation: population.outsidePopulation,
					unmeasuredBlockCount: population.unmeasuredBlocks.length,
				},
			),
		);
	}

	if (artifact.method === "postcode-overlap") {
		// Recompute each source's coverage from its published pairs.
		const { overlap, coverage } = artifact.validation;
		// Northern Ireland has no postcodes to place; any other source with no
		// target is a gap to explain.
		const unexplained = coverage.unplacedReasons.filter(
			({ reason }) => reason !== NORTHERN_IRELAND_REASON,
		);
		const off = artifact.records
			.filter((record) => record.targets.length > 0)
			.map(
				(record) =>
					[
						record.source.code,
						record.targets.reduce(
							(total, target) => total + target.sourceShare,
							0,
						),
						record.source.coverage,
					] as const,
			)
			.filter(
				([, shares, coverage]) => Math.abs(shares - coverage) > 1e-5,
			)
			.map(([code, shares]) => `${code} (${shares.toFixed(4)})`);
		findings.push(
			check(
				"postcode-overlap-coverage",
				off.length === 0 && unexplained.length === 0,
				[
					off.length > 0
						? `Sources whose pairs hold a share of their people other than their coverage: ${listed(off)}.`
						: undefined,
					unexplained.length > 0
						? `Sources with no target and no known reason: ${unexplained.map(({ reason, count }) => `${count} (${reason})`).join(", ")}.`
						: undefined,
				]
					.filter(Boolean)
					.join(" "),
				{
					minimumShare: overlap.minimumShare,
					keptPairCount: overlap.keptPairCount,
					droppedPairCount: overlap.droppedPairCount,
					droppedPopulationShare: overlap.droppedPopulationShare,
					unplacedPopulationShare: overlap.unplacedPopulationShare,
					minimumSourceCoverage: overlap.minimumSourceCoverage,
					unplacedSources:
						artifact.validation.coverage.unplacedSources,
				},
			),
		);
	}

	if (artifact.method === "area-overlap") {
		// Recompute coverage from the published shares rather than trusting
		// the compiler's own minimums, and count targets that no source
		// reaches at all.
		const { overlap } = artifact.validation;
		const sourceCoverage = artifact.records.map(
			(record) =>
				[
					record.source.code,
					record.targets.reduce(
						(total, target) => total + target.sourceShare,
						0,
					),
				] as const,
		);
		const targetShares = new Map<string, number>();
		for (const record of artifact.records) {
			for (const target of record.targets) {
				targetShares.set(
					target.code,
					(targetShares.get(target.code) ?? 0) + target.targetShare,
				);
			}
		}
		const targetAreas = inputs.areaArtifacts.find(
			(candidate) =>
				candidate.geography === artifact.to.geography &&
				candidate.boundaryRelease === artifact.to.boundaryRelease,
		);
		const targetCoverage = (targetAreas?.areas ?? []).map(
			(area) => [area.code, targetShares.get(area.code) ?? 0] as const,
		);
		// Each share is rounded to six places; allow for that per target.
		const tolerance = 5e-6;
		// A crosswalk may hold its targets to a lower bar than its sources,
		// as national parks do: most authorities contain no park at all. The
		// compiler records that bar, and the check applies the same one.
		const targetMinimum =
			overlap.minimumTargetCoverageRequired ?? overlap.minimumCoverage;
		const under = (
			entries: ReadonlyArray<readonly [string, number]>,
			required: number,
		) => entries.filter(([, coverage]) => coverage + tolerance < required);
		// A reviewed source is held to its own, declared lower bar.
		const exceptions = artifact.provenance.coverageExceptions ?? {};
		const below = [
			...sourceCoverage
				.filter(
					([code, coverage]) =>
						coverage + tolerance <
						(exceptions[code]?.minimumCoverage ??
							overlap.minimumCoverage),
				)
				.map(([code, coverage]) => `${code} (${coverage.toFixed(4)})`),
			...under(targetCoverage, targetMinimum).map(
				([code, coverage]) =>
					`${code} (${coverage.toFixed(4)}, target minimum ${targetMinimum})`,
			),
		];
		const minimum = (entries: ReadonlyArray<readonly [string, number]>) =>
			Number(
				Math.min(...entries.map(([, coverage]) => coverage)).toFixed(6),
			);
		findings.push(
			check(
				"area-coverage",
				below.length === 0 && targetCoverage.length > 0,
				`Areas below ${overlap.minimumCoverage} coverage: ${listed(below)}.`,
				{
					minimumCoverage: overlap.minimumCoverage,
					...(overlap.minimumTargetCoverageRequired === undefined
						? {}
						: {
								minimumTargetCoverageRequired:
									overlap.minimumTargetCoverageRequired,
							}),
					minimumSourceCoverage: minimum(sourceCoverage),
					minimumTargetCoverage:
						targetCoverage.length > 0
							? minimum(targetCoverage)
							: null,
				},
			),
		);

		const separated =
			(overlap.widestSliverWidthM === null ||
				overlap.widestSliverWidthM < overlap.sliverWidthM / 2) &&
			overlap.narrowestOverlapWidthM >= overlap.sliverWidthM * 2;
		findings.push(
			check(
				"sliver-separation",
				separated,
				`Pairs sit near the ${overlap.sliverWidthM} m sliver threshold.`,
				{
					sliverWidthM: overlap.sliverWidthM,
					widestSliverWidthM: overlap.widestSliverWidthM,
					narrowestOverlapWidthM: overlap.narrowestOverlapWidthM,
					sliverPairCount: overlap.sliverPairCount,
				},
			),
		);
	}

	if (artifact.method === "extent-continuity") {
		// Recompute the identity claim from each published pair rather than
		// trusting the compiler's own count.
		const { continuity } = artifact.validation;
		const { recoded } = continuity;
		const recodedTargets = artifact.records.flatMap((record) =>
			record.targets[0]?.match === "recoded"
				? [record.targets[0].code]
				: [],
		);
		const broken = artifact.records
			.filter((record) => {
				const [target] = record.targets;
				if (record.targets.length !== 1 || !target) return true;
				if (target.match === "same-code" || target.match === "reissued")
					return (
						target.code !==
							reissuedSuccessor(
								continuity.reissuedCodes,
								record.source.code,
							) ||
						(target.match === "reissued") ===
							(target.code === record.source.code) ||
						(target.claimedDifferenceM ??
							target.widestDifferenceM) >=
							continuity.sliverWidthM / 2
					);
				return (
					recoded.status !== "compared" ||
					target.code === record.source.code ||
					target.widestDifferenceM > recoded.widthCeilingM ||
					recodedTargets.filter((code) => code === target.code)
						.length !== 1
				);
			})
			.map((record) => record.source.code);
		const sameCodeCount = artifact.records.length - recodedTargets.length;
		findings.push(
			check(
				"continuity-extent",
				broken.length === 0 &&
					continuity.continuousCount === sameCodeCount &&
					recodedTargets.length ===
						(recoded.status === "compared"
							? recoded.matchedCount
							: 0),
				`Pairs that are not one same-code or declared reissued target differing by less than ${continuity.sliverWidthM / 2} m, nor one recoded target within the release pair's noise: ${listed(broken)}.`,
				{
					sliverWidthM: continuity.sliverWidthM,
					sharedCodeCount: continuity.sharedCodeCount,
					changedExtentCount: continuity.changedExtent.length,
					recodedCount: recodedTargets.length,
				},
			),
		);
	}
	return findings;
};
