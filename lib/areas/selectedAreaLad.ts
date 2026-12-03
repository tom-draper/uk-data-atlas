import type { CodeMapper } from "../data/boundaries/codeMapper";
import type { SelectedArea } from "../types/areas";
// ONS LAD25 → CTYUA25 lookup (April 2025, UK, v2).
import localAuthorityCounty from "../data/boundaries/localAuthorityCounty.json";

const COUNTY_OF_LAD: Record<string, string> = localAuthorityCounty;
const COUNTY_LOOKUP_YEAR = 2025;

export type LadResolver = Partial<
	Pick<CodeMapper, "getLadForWard" | "getCodeForYear">
>;

/** ITL charts use the selected region. Other charts use the council at the pointer. */
export function selectedAreaForChart(
	selectedArea: SelectedArea | null,
	boundaryType: string,
): SelectedArea | null {
	switch (selectedArea?.type) {
		case "itl1":
		case "itl2":
		case "itl3":
			return selectedArea.type === boundaryType
				? selectedArea
				: (selectedArea.localAuthority ?? null);
		default:
			return selectedArea;
	}
}

/**
 * The local authority containing the selected area. Wards resolve through the
 * shared ward→LAD mapping first, because the hovered map record only carries
 * a `ladCode` when the active dataset happens to provide one.
 */
export function selectedAreaLadCode(
	selectedArea: SelectedArea | null,
	codeMapper: LadResolver | undefined,
): string | undefined {
	if (!selectedArea) return undefined;
	switch (selectedArea.type) {
		case "localAuthority":
			return selectedArea.code;
		// A unitary, metropolitan or London authority is its own district;
		// a two-tier county spans several and has no single one.
		case "countyAndUnitaryAuthority":
			return COUNTY_OF_LAD[selectedArea.code] === selectedArea.code
				? selectedArea.code
				: undefined;
		case "ward":
			return (
				codeMapper?.getLadForWard?.(selectedArea.code) ??
				(selectedArea.data?.ladCode || undefined)
			);
		default:
			return undefined;
	}
}

/**
 * The county or unitary authority containing the selected area. A district
 * or ward is placed through the 2025 LAD→CTYUA lookup, after mapping its
 * authority into that vintage.
 */
export function selectedAreaCountyCode(
	selectedArea: SelectedArea | null,
	codeMapper: LadResolver | undefined,
): string | undefined {
	if (!selectedArea) return undefined;
	if (selectedArea.type === "countyAndUnitaryAuthority")
		return selectedArea.code;
	const ladCode = selectedAreaLadCode(selectedArea, codeMapper);
	if (!ladCode) return undefined;
	if (COUNTY_OF_LAD[ladCode]) return COUNTY_OF_LAD[ladCode];
	const mapped = codeMapper?.getCodeForYear?.(
		"localAuthority",
		ladCode,
		COUNTY_LOOKUP_YEAR,
	);
	return mapped ? COUNTY_OF_LAD[mapped] : undefined;
}

/**
 * Finds a local-authority-keyed record for the selected area, mapping the LAD
 * code into the dataset's boundary vintage when the direct code is absent.
 */
export function selectedAreaLadRecord<T>(
	data: Record<string, T> | undefined,
	selectedArea: SelectedArea | null,
	codeMapper: LadResolver | undefined,
	boundaryYear: number,
): T | undefined {
	const ladCode = selectedAreaLadCode(selectedArea, codeMapper);
	if (!ladCode || !data) return undefined;
	const direct = data[ladCode];
	if (direct !== undefined) return direct;
	const mapped = codeMapper?.getCodeForYear?.(
		"localAuthority",
		ladCode,
		boundaryYear,
	);
	return mapped ? data[mapped] : undefined;
}
