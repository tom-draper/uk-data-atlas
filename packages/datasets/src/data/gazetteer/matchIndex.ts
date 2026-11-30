/**
 * The upload match index wire format. The pipeline compacts each geography
 * with `compactMatchIndexLevel`, and the browser expands it again with
 * `parseMatchIndexLevel`.
 */

// Precomputed match index (pipeline/src/gazetteer/matchIndex.ts): per boundary
// level+vintage, codes and a lowercased name -> codes map. Names are not
// unique (dozens of wards are called "Castle"), so every code is kept, with
// the parents that disambiguate them where the geography has any.
export type MatchIndex = Record<
	string,
	Record<
		number,
		{
			codes: string[];
			names: Record<string, string[]>;
			parents?: Record<string, string[]>;
		}
	>
>;

/**
 * One geography as it is shipped. Most codes and names survive unchanged
 * across vintages, so each is stored once with a bit mask of the vintages it
 * appears in (bit i is `years[i]`) rather than repeated in every year's list.
 */
export type CompactMatchIndexLevel = {
	years: number[];
	codes: Record<string, number>;
	names: [name: string, code: string, mask: number][];
	/** Every parent code seen for a code, across the level's vintages. */
	parents?: Record<string, string[]>;
};

export function compactMatchIndexLevel(
	level: MatchIndex[string],
): CompactMatchIndexLevel {
	const years = Object.keys(level)
		.map(Number)
		.sort((a, b) => a - b);
	if (years.length > 31)
		throw new Error("Too many vintages for a match index mask.");

	const codes: Record<string, number> = {};
	const names = new Map<string, [string, string, number]>();
	const parents: Record<string, string[]> = {};
	years.forEach((year, i) => {
		for (const [code, codeParents] of Object.entries(
			level[year].parents ?? {},
		))
			for (const parent of codeParents)
				if (!(parents[code] ??= []).includes(parent))
					parents[code].push(parent);
		const bit = 1 << i;
		for (const code of level[year].codes)
			codes[code] = (codes[code] ?? 0) | bit;
		for (const [name, nameCodes] of Object.entries(level[year].names))
			for (const code of nameCodes) {
				const key = `${name}\u0000${code}`;
				const entry = names.get(key);
				if (entry) entry[2] |= bit;
				else names.set(key, [name, code, bit]);
			}
	});
	return {
		years,
		codes,
		names: [...names.values()],
		...(Object.keys(parents).length > 0 && { parents }),
	};
}

/** Parse one geography from the downloaded match index into per-year data. */
export function parseMatchIndexLevel(value: unknown): MatchIndex[string] {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		throw new Error("Invalid gazetteer match index level.");

	const { years, codes, names, parents } =
		value as Partial<CompactMatchIndexLevel>;
	if (
		!Array.isArray(years) ||
		years.length > 31 ||
		!years.every(Number.isInteger) ||
		typeof codes !== "object" ||
		codes === null ||
		Array.isArray(codes) ||
		!Array.isArray(names) ||
		(parents !== undefined &&
			(typeof parents !== "object" ||
				parents === null ||
				Array.isArray(parents) ||
				!Object.values(parents).every(
					(codeParents) =>
						Array.isArray(codeParents) &&
						codeParents.every(
							(parent) => typeof parent === "string",
						),
				)))
	)
		throw new Error("Invalid gazetteer match index level.");

	const full = (1 << years.length) - 1;
	const validMask = (mask: unknown): mask is number =>
		Number.isInteger(mask) &&
		(mask as number) > 0 &&
		((mask as number) & ~full) === 0;

	const level: MatchIndex[string] = {};
	for (const year of years)
		level[year] = { codes: [], names: {}, ...(parents && { parents }) };
	const eachYear = (mask: number, visit: (year: number) => void) =>
		years.forEach((year, i) => {
			if (mask & (1 << i)) visit(year);
		});

	for (const [code, mask] of Object.entries(codes)) {
		if (!validMask(mask))
			throw new Error("Invalid gazetteer match index codes.");
		eachYear(mask, (year) => level[year].codes.push(code));
	}
	for (const entry of names) {
		if (
			!Array.isArray(entry) ||
			typeof entry[0] !== "string" ||
			typeof entry[1] !== "string" ||
			!validMask(entry[2])
		)
			throw new Error("Invalid gazetteer match index names.");
		const [name, code, mask] = entry;
		eachYear(mask, (year) => (level[year].names[name] ??= []).push(code));
	}
	return level;
}
