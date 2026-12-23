import { declaredEditionYears } from "@/lib/datasets/declared";
import type { MapOptions } from "@/lib/types/mapOptions";

/**
 * Where a map's options are kept. An earlier edition of a deprivation index
 * shares its dataset type with the latest, so it has an entry of its own and
 * choosing a measure on one edition leaves the other alone.
 */
export const mapOptionsKey = (type: string, year: number): keyof MapOptions =>
	(declaredEditionYears(type).includes(year)
		? `${type}-${year}`
		: type) as keyof MapOptions;

/**
 * The options with one edition's own in place of its type's, for the map and
 * legend, which read options by dataset type.
 */
export function mapOptionsFor(
	options: MapOptions,
	type: string,
	year: number,
): MapOptions {
	const key = mapOptionsKey(type, year);
	return key === type ? options : { ...options, [type]: options[key] };
}
