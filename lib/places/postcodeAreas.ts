import { parsePostcode, writtenPostcode } from "./postcodePages";
import { loadPostcodeDistricts, loadPostcodeSectors } from "./postcodes";
import { lookupPostcodeUnit } from "./postcodeUnit";

export type PostcodeAreas = {
	/** As written, "M41 6AB". */
	postcode: string;
	/** The council's code. */
	localAuthority: string;
	/** The ward's code, for a full postcode only, as others cover several. */
	ward?: string;
};

/**
 * The areas a postcode falls in. A district or sector is given the council
 * holding most of its postcodes. Undefined where there is no such postcode.
 */
export async function postcodeAreas(
	query: string,
): Promise<PostcodeAreas | undefined> {
	const parsed = parsePostcode(query);
	if (!parsed) return undefined;
	const postcode = writtenPostcode(parsed);
	if (parsed.unit) {
		const areas = lookupPostcodeUnit(postcode.replace(" ", ""))?.areas;
		return areas?.localAuthority
			? {
					postcode,
					localAuthority: areas.localAuthority,
					ward: areas.ward,
				}
			: undefined;
	}
	const entry = parsed.sector
		? (await loadPostcodeSectors())?.sectors[postcode]
		: (await loadPostcodeDistricts())?.districts[postcode];
	const localAuthority = entry?.areas.localAuthority[0]?.[0];
	return localAuthority ? { postcode, localAuthority } : undefined;
}
