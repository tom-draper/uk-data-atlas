/**
 * Settling names that mean more than one area. The API lists every area a
 * shared name could mean; the user picks one per name, and the check reads
 * the pick as a match from then on.
 */
import type { DiagnoseInput } from "./diagnose";
import type { AreaParents, ValidatedArea, ValidatedValue } from "./types";

export type Candidate = ValidatedArea & { match?: string };

/** One distinct ambiguous name, with the parent it was sent beside. */
export interface AmbiguousName {
	key: string;
	value: string;
	parent?: string;
	/** How many rows carry it. */
	rows: number;
	candidates: Candidate[];
}

/** Maps an ambiguous name's key to the code of the area chosen for it. */
export type Choices = ReadonlyMap<string, string>;

/** A name and its parent together, since a parent can settle a name. */
export function nameKey(value: ValidatedValue): string {
	return `${value.value.trim().toLowerCase()}\u0000${(value.parent?.value ?? "").trim().toLowerCase()}`;
}

/** The distinct ambiguous names, most rows first. */
export function ambiguousNames(input: DiagnoseInput): AmbiguousName[] {
	const byKey = new Map<string, AmbiguousName>();
	for (const value of input.primary.values) {
		if (value.status !== "ambiguous" || !value.candidates?.length) continue;
		const key = nameKey(value);
		const found = byKey.get(key);
		if (found) found.rows++;
		else
			byKey.set(key, {
				key,
				value: value.value,
				parent: value.parent?.value || undefined,
				rows: 1,
				candidates: value.candidates,
			});
	}
	return [...byKey.values()].sort(
		(a, b) => b.rows - a.rows || a.value.localeCompare(b.value),
	);
}

const pickedFrom = (
	value: ValidatedValue,
	code: string,
): ValidatedArea | undefined => {
	const found = value.candidates?.find(
		(candidate) => candidate.code === code,
	);
	return found && { id: found.id, code: found.code, name: found.name };
};

function settle(value: ValidatedValue, choices: Choices): ValidatedValue {
	if (value.status !== "ambiguous") return value;
	const code = choices.get(nameKey(value));
	const area = code ? pickedFrom(value, code) : undefined;
	if (!area) return value;
	const count = value.candidates?.length ?? 0;
	return {
		...value,
		status: "matched",
		area,
		detail: `You chose this from ${count} areas sharing the name`,
	};
}

/**
 * The check's input with the chosen areas read as matches. The latest
 * release's value is settled too when the same code is among its candidates.
 */
export function applyChoices(
	input: DiagnoseInput,
	choices: Choices,
): DiagnoseInput {
	if (choices.size === 0) return input;
	return {
		...input,
		primary: {
			...input.primary,
			values: input.primary.values.map((value) => settle(value, choices)),
		},
		latest: input.latest && {
			...input.latest,
			values: input.latest.values.map((value, index) => {
				const primary = input.primary.values[index];
				if (!primary || value.status !== "ambiguous") return value;
				const code = choices.get(nameKey(primary));
				const area = code ? pickedFrom(value, code) : undefined;
				return area ? { ...value, status: "matched", area } : value;
			}),
		},
	};
}

const PARENT_ORDER = [
	"localAuthority",
	"county",
	"combinedAuthority",
	"region",
	"country",
];

/** The name of the area holding a candidate, to tell same-named areas apart. */
export function parentLabel(parents: AreaParents): string | undefined {
	const within = parents.relationships
		.filter(
			(entry) =>
				entry.relation === "within" && entry.counterpart.labels?.length,
		)
		.map((entry) => {
			const rank = PARENT_ORDER.indexOf(entry.counterpart.geography);
			return {
				rank: rank === -1 ? PARENT_ORDER.length : rank,
				label: entry.counterpart.labels![0],
			};
		})
		.sort((a, b) => a.rank - b.rank);
	return within[0]?.label;
}
