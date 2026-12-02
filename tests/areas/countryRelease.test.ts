import {
	countryRelease,
	releaseMonth,
	supersededAt,
} from "@uk-data-atlas/areas";
import type { BoundaryRegistry } from "@uk-data-atlas/geography";
import { describe, expect, it } from "vitest";

type Release = BoundaryRegistry["releases"][number];

const release = (id: string, extra: Partial<Release> = {}): Release =>
	({
		id,
		geography: "country",
		title: id,
		coverage: { countries: ["E", "N", "S", "W"] },
		...extra,
	}) as Release;

/** countryRelease as it was before it used newestBoundaryRelease. */
const previousCountryRelease = (
	releases: Release[],
	month: string | undefined,
) => {
	const dated = releases
		.filter(
			(r) =>
				releaseMonth(r.id) !== undefined &&
				!supersededAt(
					releases,
					r,
					[month ?? "9999-12", releaseMonth(r.id)!].sort()[1]!,
				),
		)
		.sort((left, right) => left.id.localeCompare(right.id));
	if (dated.length === 0) return undefined;
	if (month === undefined) return dated.at(-1)!.id;
	return (
		dated.filter((r) => releaseMonth(r.id)! <= month).at(-1) ?? dated[0]!
	).id;
};

const resolverFor = (releases: Release[]) => ({
	boundaryReleasesFor: () => releases,
	hasAreaRelease: () => true,
});

describe("countryRelease", () => {
	const releases = [
		release("2024-12-uk-bfc"),
		release("2022-12-uk-bgc"),
		release("2022-12-uk-bgc-v2"),
		release("2023-12-uk-bgc", {
			deprecation: {
				deprecated: "2026-01-01",
				replacedBy: "2024-12-uk-bfc",
				reason: "Replaced.",
			},
		}),
		release("1997-uk"),
	];

	it.each([
		undefined,
		"2021-06",
		"2022-12",
		"2023-12",
		"2024-06",
		"2024-12",
		"2030-01",
	])("chooses the same release as before for %s", (month) => {
		const chosen = countryRelease(resolverFor(releases), month);
		expect(chosen).toBe(previousCountryRelease(releases, month));
	});

	it("chooses the newest release on or before the month", () => {
		const resolver = resolverFor(releases);
		expect(countryRelease(resolver, undefined)).toBe("2024-12-uk-bfc");
		expect(countryRelease(resolver, "2023-12")).toBe("2023-12-uk-bgc");
		expect(countryRelease(resolver, "2023-06")).toBe("2022-12-uk-bgc-v2");
		expect(countryRelease(resolver, "2021-06")).toBe("2022-12-uk-bgc");
	});
});
