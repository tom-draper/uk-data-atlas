import { sha256 } from "@uk-data-atlas/artifacts";
import type { AreaReleaseArtifact } from "@uk-data-atlas/areas";
import type { BoundaryRelease } from "@uk-data-atlas/catalogue";
import { NONE, parsePostcode } from "@uk-data-atlas/geography";
import { readFileSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import {
	isAtomRow,
	onspdEdition,
	readPostcodeRows,
} from "../crosswalk-weights/atoms.ts";
import type { Placement } from "../crosswalk-weights/weigh.ts";

const GEOGRAPHIES = ["postcodeDistrict", "postcodeSector"] as const;
export type PostcodeGeography = (typeof GEOGRAPHIES)[number];

export const isPostcodeGeography = (
	geography: string,
): geography is PostcodeGeography =>
	GEOGRAPHIES.some((candidate) => candidate === geography);

export const postcodeDirectoryReleases = (root: string): BoundaryRelease[] => {
	if (!existsSync(join(root, "data/source/postcodes/onspd"))) return [];
	const raw = readFileSync(join(onspdEdition(root), "meta.json"), "utf8");
	const metadata = JSON.parse(raw) as {
		temporalCoverage: string;
		publisher: string;
		sourceUrl: string;
		retrieved?: string;
		licence: BoundaryRelease["source"]["licence"];
	};
	return GEOGRAPHIES.map((geography) => ({
		id: `${metadata.temporalCoverage}-gb-onspd`,
		geography,
		title:
			geography === "postcodeDistrict"
				? "Postcode districts"
				: "Postcode sectors",
		description:
			"Live small-user postcode atoms in the named ONS Postcode Directory snapshot.",
		temporalCoverage: metadata.temporalCoverage,
		coverage: { countries: ["E92000001", "S92000003", "W92000004"] },
		source: {
			publisher: metadata.publisher,
			url: metadata.sourceUrl,
			retrievedAt: metadata.retrieved,
			licence: metadata.licence,
		},
		metadataHash: sha256(raw),
	}));
};

export const postcodeMembership = async (
	root: string,
	atoms?: { count: number; postcodes: number },
) => {
	const directory = onspdEdition(root);
	const memberships = GEOGRAPHIES.map((geography) => ({
		geography,
		codes: new Map<string, number>(),
		area: atoms && new Int32Array(atoms.count).fill(NONE),
	}));
	let at = 0;
	for await (const row of readPostcodeRows(directory)) {
		if (!isAtomRow(row)) continue;
		if (atoms && at >= atoms.postcodes)
			throw new Error("More postcode rows than postcode atoms");
		const postcode = parsePostcode(row.postcode);
		if (
			/^[ESW]/.test(row.outputArea) &&
			postcode?.kind === "unit" &&
			postcode.area !== "BT"
		) {
			const district = postcode.district;
			const sector = `${district} ${postcode.compact.at(-3)}`;
			for (const [index, code] of [district, sector].entries()) {
				const member = memberships[index]!;
				let position = member.codes.get(code);
				if (position === undefined) {
					position = member.codes.size;
					member.codes.set(code, position);
				}
				if (member.area) member.area[at] = position;
			}
		}
		at += 1;
	}
	if (atoms && at !== atoms.postcodes)
		throw new Error(
			`${at} postcode rows for ${atoms.postcodes} postcode atoms`,
		);
	return {
		edition: basename(directory),
		memberships: memberships.map(({ geography, codes, area }) => ({
			geography,
			codes: [...codes.keys()],
			placement:
				area &&
				({ codes: [...codes.keys()], area } satisfies Placement),
		})),
	};
};

export const postcodeAreaArtifacts = async (
	root: string,
	releases: readonly BoundaryRelease[],
): Promise<AreaReleaseArtifact[]> => {
	const postcodeReleases = releases.filter((release) =>
		isPostcodeGeography(release.geography),
	);
	if (!postcodeReleases.length) return [];
	const { memberships } = await postcodeMembership(root);
	return postcodeReleases.map(({ id, geography }) => {
		const codes = memberships.find(
			(member) => member.geography === geography,
		)!.codes;
		const content = {
			schemaVersion: 1 as const,
			geography,
			boundaryRelease: id,
			codeProperty: "code",
			nameProperty: "name",
			areas: codes.sort().map((code) => ({ code, name: code })),
		};
		return { ...content, contentHash: sha256(JSON.stringify(content)) };
	});
};
