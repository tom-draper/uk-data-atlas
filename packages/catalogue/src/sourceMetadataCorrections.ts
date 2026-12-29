/**
 * Reviewed corrections to the source metadata, keyed by the source's folder
 * under `data/source`, whose files are never edited.
 */
export const sourceMetadataCorrections: Readonly<
	Record<string, { kind?: "lookup"; title?: string; sourceUrl: string }>
> = {
	"boundaries/data-zone/2011-12-sc-nc": {
		kind: "lookup",
		title: "Data Zones (December 2011) Names and Codes in SC",
		sourceUrl:
			"https://www.arcgis.com/home/item.html?id=7c87718da5d446ddb6fd3a532c638658",
	},
	// The publishers moved these pages.
	"infrastructure/digital-connectivity/broadband": {
		sourceUrl:
			"https://www.ofcom.org.uk/phones-and-broadband/coverage-and-speeds/connected-nations-20252/data-downloads-2025",
	},
	"transport/road-safety/road-collisions": {
		sourceUrl:
			"https://www.gov.uk/government/statistical-data-sets/road-safety-open-data",
	},
};
