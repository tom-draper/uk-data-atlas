import {
	postcodeLookupPoint,
	readSqlitePostcodeIndex as readPostcodeIndex,
} from "@uk-data-atlas/places/postcodes";
import { join } from "node:path";

/**
 * Every postcode's centroid in the postcode index, in shard order, as shared
 * arrays a worker can read. A postcode with no centroid is NaN.
 */
export const readPostcodeCoordinates = (repositoryRoot: string) => {
	const databasePath = join(
		repositoryRoot,
		"data/build/postcode-index.sqlite",
	);
	const postcodeIndex = readPostcodeIndex(repositoryRoot, databasePath, {
		standalone: true,
	});
	const postcodeArtifact = postcodeIndex.artifact;
	const count = postcodeArtifact.counts.postcodes;
	const longitudes = new SharedArrayBuffer(count * 8);
	const latitudes = new SharedArrayBuffer(count * 8);
	const lng = new Float64Array(longitudes).fill(Number.NaN);
	const lat = new Float64Array(latitudes).fill(Number.NaN);
	let at = 0;
	for (const entry of postcodeArtifact.shards) {
		for (const centroid of postcodeIndex.centroidsInDistrict(
			entry.district,
		)) {
			if (centroid) {
				const point = postcodeLookupPoint(centroid);
				lng[at] = point.lng;
				lat[at] = point.lat;
			}
			at += 1;
		}
	}
	if (at !== count)
		throw new Error(
			`The postcode index counts ${count} postcodes but holds ${at}.`,
		);
	return { postcodeArtifact, lng, lat, longitudes, latitudes };
};
