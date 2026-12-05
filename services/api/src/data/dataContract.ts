import { route } from "../contract/servedContract";
import { dataChangeMetadata } from "./dataChangeMetadata";
import { dataCompareMetadata } from "./dataCompareMetadata";
import { dataConvertMetadata } from "./dataConvertMetadata";
import { dataObservationsMetadata } from "./dataObservationsMetadata";
import { dataRankingsMetadata } from "./dataRankingsMetadata";
import { dataReleasesMetadata } from "./dataReleasesMetadata";
import { dataSeriesMetadata } from "./dataSeriesMetadata";
import { dataValueMetadata } from "./dataValueMetadata";

export const dataObservationsContract = route(
	"get",
	"/data/:measureId",
	dataObservationsMetadata,
);
export const dataConvertContract = route(
	"get",
	"/data/:measureId/convert",
	dataConvertMetadata,
);
export const dataSeriesContract = route(
	"get",
	"/data/:measureId/series",
	dataSeriesMetadata,
);
export const dataReleasesContract = route(
	"get",
	"/data/:measureId/releases",
	dataReleasesMetadata,
);
export const dataRankingsContract = route(
	"get",
	"/data/:measureId/rankings",
	dataRankingsMetadata,
);
export const dataValueContract = route(
	"get",
	"/data/:measureId/value",
	dataValueMetadata,
);
export const dataChangeContract = route(
	"get",
	"/data/:measureId/change",
	dataChangeMetadata,
);
export const dataCompareContract = route(
	"get",
	"/data/:measureId/compare",
	dataCompareMetadata,
);
