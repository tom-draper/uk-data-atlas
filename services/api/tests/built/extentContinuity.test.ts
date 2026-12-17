import { artifactDirectory } from "@uk-data-atlas/atlas-db";
import assert from "node:assert/strict";
import { readStoredText } from "@uk-data-atlas/artifacts";
import { dirname, join, resolve } from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import type {
	CrosswalkArtifact,
	CrosswalkInventory,
} from "@uk-data-atlas/relationships";

const publicDirectory = artifactDirectory(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../../.."),
);

const read = <T>(path: string) =>
	JSON.parse(readStoredText(join(publicDirectory, path))) as T;

const inventory = read<CrosswalkInventory>("crosswalk-inventory.json");
const artifact = (entry: CrosswalkInventory["crosswalks"][number]) =>
	read<CrosswalkArtifact>(entry.artifact);
const endpoints = (entry: CrosswalkInventory["crosswalks"][number]) =>
	`${entry.from.geography}/${entry.from.boundaryRelease}|${entry.to.geography}/${entry.to.boundaryRelease}`;

test("never carries a renumbered area onto another successor than an official lookup names", () => {
	const official = new Map(
		inventory.crosswalks
			.filter(
				(entry) =>
					entry.method === "official-lookup" &&
					(entry.relationshipPurpose ?? "identity") === "identity",
			)
			.map((entry) => [endpoints(entry), entry]),
	);
	let compared = 0;
	for (const entry of inventory.crosswalks) {
		if (entry.method !== "extent-continuity") continue;
		const lookup = official.get(endpoints(entry));
		if (!lookup) continue;
		const successors = new Map(
			artifact(lookup).records.map((record) => [
				record.source.code,
				new Set(record.targets.map((target) => target.code)),
			]),
		);
		for (const record of artifact(entry).records) {
			const [target] = record.targets;
			if (!target || !("match" in target) || target.match !== "recoded")
				continue;
			// The lookup is silent on some recodings, such as Wycombe's
			// unparished area becoming Buckinghamshire's: only a successor it
			// names for the same code contradicts the pairing.
			const named = successors.get(record.source.code);
			if (!named) continue;
			compared += 1;
			assert.ok(
				named.has(target.code),
				`${entry.id}: ${record.source.code} -> ${target.code} is not a successor ${lookup.id} names`,
			);
		}
	}
	assert.ok(compared > 0, "No recoded pair had an official lookup to check");
});

test("never marks a 2010-set constituency as changed, since none did until 2024", () => {
	// The December 2015 file is Great Britain only, and 2024 is a new set.
	const between = inventory.crosswalks.filter(
		(entry) =>
			entry.method === "extent-continuity" &&
			entry.from.geography === "constituency" &&
			entry.from.boundaryRelease >= "2016-12" &&
			entry.to.boundaryRelease <= "2022-12-uk-bgc",
	);
	assert.ok(between.length >= 5);
	for (const entry of between) {
		const crosswalk = artifact(entry);
		if (crosswalk.method !== "extent-continuity") continue;
		const { continuity } = crosswalk.validation;
		// Generalisation can still leave a pair undecided, as when two
		// neighbours each claim a 75 m strip of their shared border; it must
		// never be called a change.
		assert.deepEqual(
			continuity.changedExtent
				.filter(({ relation }) => relation === "changed")
				.map(({ code }) => code),
			[],
			`${entry.id} marks unchanged constituencies as changed`,
		);
		assert.ok(
			continuity.continuousCount >= continuity.sharedCodeCount * 0.99,
			`${entry.id} carries on only ${continuity.continuousCount} of ${continuity.sharedCodeCount}`,
		);
	}
});
