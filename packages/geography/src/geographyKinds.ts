/** Geography identifiers used by published UK Data Atlas boundary releases. */
export const GEOGRAPHY_KINDS = [
	"builtUpArea",
	"ceremonialCounty",
	"combinedAuthority",
	"communitySafetyPartnership",
	"constituency",
	"clinicalCommissioningGroup",
	"country",
	"countyAndUnitaryAuthority",
	"countyElectoralDivision",
	"dataZone",
	"districtElectoralArea",
	"fireAndRescueAuthority",
	"healthAndSocialCarePartnership",
	"integratedCareBoard",
	"intermediateZone",
	"itl1",
	"itl2",
	"itl3",
	"localAuthority",
	"localEnterprisePartnership",
	"localHealthBoard",
	"localPlanningAuthority",
	"londonAssemblyConstituency",
	"lsoa",
	"majorTownAndCity",
	"msoa",
	"nationalPark",
	"nhsEnglandRegion",
	"outputArea",
	"parish",
	"policeForceArea",
	"region",
	"scottishHealthBoard",
	"scottishParliamentaryConstituency",
	"scottishParliamentaryRegion",
	"seneddConstituency",
	"seneddElectoralRegion",
	"subIntegratedCareBoardLocation",
	"superOutputArea",
	"travelToWorkArea",
	"ward",
] as const;

export type GeographyKind = (typeof GEOGRAPHY_KINDS)[number];

export const isGeographyKind = (value: unknown): value is GeographyKind =>
	typeof value === "string" && GEOGRAPHY_KINDS.some((kind) => kind === value);

/** Geographies currently supported for source-exact measure partitions. */
export type MeasureGeographyKind =
	| "communitySafetyPartnership"
	| "constituency"
	| "countyAndUnitaryAuthority"
	| "dataZone"
	| "itl1"
	| "itl2"
	| "itl3"
	| "localAuthority"
	| "localPlanningAuthority"
	| "lsoa"
	| "msoa"
	| "superOutputArea"
	| "ward";
