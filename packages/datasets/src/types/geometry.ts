// lib/types/geometry.ts
type ValueOf<T> = T[keyof T];

// Ward properties by year
interface WardProperties2026 {
	LAD26CD: string;
	LAD26NM: string;
	WD26CD: string;
	WD26NM: string;
}

interface WardProperties2025 {
	LAD25CD: string;
	LAD25NM: string;
	WD25CD: string;
	WD25NM: string;
}

interface WardProperties2024 {
	LAD24CD: string;
	LAD24NM: string;
	WD24CD: string;
	WD24NM: string;
}

interface WardProperties2023 {
	WD23CD: string;
	WD23NM: string;
}

interface WardProperties2022 {
	LAD22CD: string;
	LAD22NM: string;
	WD22CD: string;
	WD22NM: string;
}

interface WardProperties2020 {
	WD20CD: string;
	WD20NM: string;
}

interface WardProperties2021 {
	WD21CD: string;
	WD21NM: string;
}

interface WardProperties2019 {
	WD19CD: string;
	WD19NM: string;
	lad19cd: string;
	lad19nm: string;
	wd19cd: string;
	wd19nm: string;
}

interface WardProperties2015 {
	wd15cd: string;
	wd15nm: string;
	lad15cd: string;
}

interface WardProperties2011 {
	wd11cd: string;
	wd11nm: string;
}

interface WardProperties2018 {
	lad18cd: string;
	lad18nm: string;
	wd18cd: string;
	wd18nm: string;
}

interface WardProperties2017 {
	lad17cd: string;
	lad17nm: string;
	wd17cd: string;
	wd17nm: string;
}

interface WardProperties2016 {
	lad16cd: string;
	lad16nm: string;
	wd16cd: string;
	wd16nm: string;
}

// Local Authority properties by year
interface LocalAuthorityProperties2025 {
	LAD25CD: string;
	LAD25NM: string;
}

interface LocalAuthorityProperties2024 {
	LAD24CD: string;
	LAD24NM: string;
}

interface LocalAuthorityProperties2023 {
	LAD23CD: string;
	LAD23NM: string;
}

interface LocalAuthorityProperties2022 {
	LAD22CD: string;
	LAD22NM: string;
}

interface LocalAuthorityProperties2021 {
	LAD21CD: string;
	LAD21NM: string;
}

interface LocalAuthorityProperties2020 {
	LAD20CD: string;
	LAD20NM: string;
}

interface LocalAuthorityProperties2018 {
	lad18cd: string;
	lad18nm: string;
}

interface LocalAuthorityProperties2019 {
	LAD19CD: string;
	LAD19NM: string;
	lad19cd: string;
	lad19nm: string;
}

interface LocalAuthorityProperties2017 {
	LAD17CD: string;
	LAD17NM: string;
}

interface LocalAuthorityProperties2016 {
	LAD16CD: string;
	LAD16NM: string;
}

interface LocalAuthorityProperties2011 {
	lad11cd: string;
	lad11nm: string;
}

interface LocalAuthorityProperties2009 {
	lad09cd: string;
	lad09nm: string;
}

interface LocalAuthorityProperties2008 {
	LAD08CD: string;
	LAD08NM: string;
}

// Constituency properties by year
interface ConstituencyProperties2024 {
	PCON24CD: string;
	PCON24NM: string;
}

interface ConstituencyProperties2019 {
	pcon19cd: string;
	pcon19nm: string;
}

interface ConstituencyProperties2022 {
	PCON22CD: string;
	PCON22NM: string;
}

interface ConstituencyProperties2021 {
	PCON21CD: string;
	PCON21NM: string;
}

interface ConstituencyProperties2020 {
	PCON20CD: string;
	PCON20NM: string;
}

interface ConstituencyProperties2018 {
	pcon18cd: string;
	pcon18nm: string;
}

interface ConstituencyProperties2017 {
	PCON17CD: string;
	PCON17NM: string;
}

interface ConstituencyProperties2015 {
	pcon15cd: string;
	pcon15nm: string;
}

interface ConstituencyProperties2016 {
	pcon16cd: string;
	pcon16nm: string;
}

// LSOA properties by year
interface LSOAProperties2011 {
	LSOA11CD: string;
	LSOA11NM: string;
}

interface LSOAProperties2021 {
	LSOA21CD: string;
	LSOA21NM: string;
}

interface LSOAProperties2001 {
	LSOA01CD: string;
	LSOA01NM: string;
}

// Scottish Data Zone properties
// The ONS portal republishes Scottish data zones under the standard code
// spelling; the Scottish Government's own file uses DataZone/Name.
interface DataZoneOnsProperties2011 {
	DZ11CD: string;
	DZ11NM: string;
}

interface DataZoneProperties2011 {
	DataZone: string;
	Name: string;
}

// The Scottish Government's 2001 data zones. Most have a blank DZ_NAME.
interface DataZoneProperties2001 {
	DZ_CODE: string;
	DZ_NAME: string;
}

// The Scottish Government's 2022 data zones, and NISRA's Census 2021 data
// zones for Northern Ireland, which share the name but not the code system.
interface DataZoneProperties2022 {
	dzcode: string;
	dzname: string;
}

interface DataZoneNiProperties2021 {
	DZ2021_cd: string;
	DZ2021_nm: string;
}

// Country properties by year
interface CountryProperties2020 {
	CTRY20CD: string;
	CTRY20NM: string;
}

interface CountryProperties2021 {
	CTRY21CD: string;
	CTRY21NM: string;
}

interface CountryProperties2022 {
	CTRY22CD: string;
	CTRY22NM: string;
}

interface CountryProperties2023 {
	CTRY23CD: string;
	CTRY23NM: string;
}

interface CountryProperties2024 {
	CTRY24CD: string;
	CTRY24NM: string;
}

interface CountryProperties2025 {
	CTRY25CD: string;
	CTRY25NM: string;
}

// Local planning authority properties by year
interface LocalPlanningAuthorityProperties2019 {
	lpa19cd: string;
	lpa19nm: string;
}

// Region properties by year
interface RegionProperties2025 {
	RGN25CD: string;
	RGN25NM: string;
}

// County and unitary authority properties by year
interface CountyAndUnitaryAuthorityProperties2025 {
	CTYUA25CD: string;
	CTYUA25NM: string;
}

// Integrated care board properties by year
interface IntegratedCareBoardProperties2023 {
	ICB23CD: string;
	ICB23NM: string;
}

interface IntegratedCareBoardProperties2026 {
	ICB26CD: string;
	ICB26NM: string;
}

// Middle layer super output area properties by year
interface MSOAProperties2001 {
	MSOA01CD: string;
	MSOA01NM: string;
}

interface MSOAProperties2011 {
	MSOA11CD: string;
	MSOA11NM: string;
}

interface MSOAProperties2021 {
	MSOA21CD: string;
	MSOA21NM: string;
}

interface CommunitySafetyPartnershipProperties2023 {
	CSP23CD: string;
	CSP23NM: string;
}

interface PoliceForceAreaProperties2023 {
	PFA23CD: string;
	PFA23NM: string;
}

interface CeremonialCountyProperties2025 {
	CCTY25CD: string;
	CCTY25NM: string;
}

interface CombinedAuthorityProperties2025 {
	CAUTH25CD: string;
	CAUTH25NM: string;
}

interface Itl1Properties2018 {
	nuts118cd: string;
	nuts118nm: string;
}

interface Itl2Properties2018 {
	nuts218cd: string;
	nuts218nm: string;
}

interface Itl3Properties2018 {
	nuts318cd: string;
	nuts318nm: string;
}

interface Itl1Properties2021 {
	ITL121CD: string;
	ITL121NM: string;
}

interface Itl2Properties2021 {
	ITL221CD: string;
	ITL221NM: string;
}

interface Itl3Properties2021 {
	ITL321CD: string;
	ITL321NM: string;
}

interface Itl1Properties2025 {
	ITL125CD: string;
	ITL125NM: string;
}

interface Itl2Properties2025 {
	ITL225CD: string;
	ITL225NM: string;
}

interface Itl3Properties2025 {
	ITL325CD: string;
	ITL325NM: string;
}

interface MajorTownAndCityProperties2015 {
	TCITY15CD: string;
	TCITY15NM: string;
}

interface ScottishParliamentaryConstituencyProperties2021 {
	SPC21CD: string;
	SPC21NM: string;
}

interface ScottishParliamentaryConstituencyProperties2026 {
	SPC26CD: string;
	SPC26NM: string;
}

interface ScottishParliamentaryConstituencyProperties2022 {
	SPC22CD: string;
	SPC22NM: string;
}

interface ScottishParliamentaryConstituencyProperties2016 {
	spc16cd: string;
	spc16nm: string;
}

interface ScottishParliamentaryRegionProperties2022 {
	SPR22CD: string;
	SPR22NM: string;
}

interface SeneddConstituencyProperties2026 {
	SENC26CD: string;
	SENC26NM: string;
}

interface SeneddConstituencyProperties2022 {
	SENC22CD: string;
	SENC22NM: string;
}

interface SeneddElectoralRegionProperties2022 {
	SENER22CD: string;
	SENER22NM: string;
}

interface LocalHealthBoardProperties2023 {
	LHB23CD: string;
	LHB23NM: string;
}

interface NhsEnglandRegionProperties2022 {
	NHSER22CD: string;
	NHSER22NM: string;
}

interface NhsEnglandRegionProperties2024 {
	NHSER24CD: string;
	NHSER24NM: string;
}

interface LocalEnterprisePartnershipProperties2020 {
	lep20cd: string;
	lep20nm: string;
}

interface LocalEnterprisePartnershipProperties2021 {
	LEP21CD: string;
	LEP21NM: string;
}

interface LocalEnterprisePartnershipProperties2022 {
	LEP22CD: string;
	LEP22NM: string;
}

interface ClinicalCommissioningGroupProperties2019 {
	CCG19CD: string;
	CCG19NM: string;
}

interface ClinicalCommissioningGroupProperties2020 {
	ccg20cd: string;
	ccg20nm: string;
}

interface ClinicalCommissioningGroupProperties2021 {
	CCG21CD: string;
	CCG21NM: string;
}

interface SubIntegratedCareBoardLocationProperties2026 {
	SICBL26CD: string;
	SICBL26NM: string;
	ICB26CD: string;
}

interface FireAndRescueAuthorityProperties2021 {
	FRA21CD: string;
	FRA21NM: string;
}

interface NationalParkProperties2020 {
	NPARK20CD: string;
	NPARK20NM: string;
}

interface CountyElectoralDivisionProperties2017 {
	CED17CD: string;
	CED17NM: string;
}

interface CountyElectoralDivisionProperties2023 {
	CED23CD: string;
	CED23NM: string;
}

interface CountyElectoralDivisionProperties2025 {
	CED25CD: string;
	CED25NM: string;
}

interface LondonAssemblyConstituencyProperties2018 {
	lac18cd: string;
	lac18nm: string;
}

interface DistrictElectoralAreaProperties2012 {
	DEA14CD: string;
	DEA14NM: string;
}

interface BuiltUpAreaProperties2011 {
	BUA11CD: string;
	BUA11NM: string;
}

interface BuiltUpAreaProperties2022 {
	BUA22CD: string;
	BUA22NM: string;
}

interface BuiltUpAreaProperties2024 {
	BUA24CD: string;
	BUA24NM: string;
}

interface TravelToWorkAreaProperties2011 {
	TTWA11CD: string;
	TTWA11NM: string;
}

interface ParishProperties2026 {
	PARNCP26CD: string;
	PARNCP26NM: string;
}

interface ParishProperties2023 {
	PARNCP23CD: string;
	PARNCP23NM: string;
}

interface ParishProperties2022 {
	PARNCP22CD: string;
	PARNCP22NM: string;
}

interface ParishProperties2021 {
	PARNCP21CD: string;
	PARNCP21NM: string;
}

interface ParishProperties2019 {
	parncp19cd: string;
	parncp19nm: string;
}

interface ParishProperties2025 {
	PARNCP25CD: string;
	PARNCP25NM: string;
}

interface ParishProperties2024 {
	PARNCP24CD: string;
	PARNCP24NM: string;
}

// NI Super Output Area properties
interface SuperOutputAreaProperties2011 {
	SOA_CODE: string;
	SOA_LABEL: string;
	SOA2011: string;
	SOA: string;
}

// Unified mapping of all boundary types by year
// Earlier ONS editions of geographies served above
interface CombinedAuthorityProperties2021 {
	CAUTH21CD: string;
	CAUTH21NM: string;
}

interface CombinedAuthorityProperties2022 {
	CAUTH22CD: string;
	CAUTH22NM: string;
}

interface CombinedAuthorityProperties2023 {
	CAUTH23CD: string;
	CAUTH23NM: string;
}

interface CommunitySafetyPartnershipProperties2017 {
	csp17cd: string;
	csp17nm: string;
}

interface CommunitySafetyPartnershipProperties2019 {
	CSP19CD: string;
	CSP19NM: string;
}

interface CommunitySafetyPartnershipProperties2020 {
	CSP20CD: string;
	CSP20NM: string;
}

interface CommunitySafetyPartnershipProperties2021 {
	CSP21CD: string;
	CSP21NM: string;
}

interface CommunitySafetyPartnershipProperties2022 {
	CSP22CD: string;
	CSP22NM: string;
}

interface CountyAndUnitaryAuthorityProperties2019 {
	ctyua19cd: string;
	ctyua19nm: string;
}

interface CountyAndUnitaryAuthorityProperties2020 {
	CTYUA20CD: string;
	CTYUA20NM: string;
}

interface CountyAndUnitaryAuthorityProperties2021 {
	CTYUA21CD: string;
	CTYUA21NM: string;
}

interface CountyAndUnitaryAuthorityProperties2022 {
	CTYUA22CD: string;
	CTYUA22NM: string;
}

interface CountyAndUnitaryAuthorityProperties2023 {
	CTYUA23CD: string;
	CTYUA23NM: string;
}

interface CountyAndUnitaryAuthorityProperties2024 {
	CTYUA24CD: string;
	CTYUA24NM: string;
}

interface CountyElectoralDivisionProperties2024 {
	CED24CD: string;
	CED24NM: string;
}

interface CountyElectoralDivisionProperties2026 {
	CED26CD: string;
	CED26NM: string;
}

interface FireAndRescueAuthorityProperties2017 {
	fra17cd: string;
	fra17nm: string;
}

interface FireAndRescueAuthorityProperties2019 {
	FRA19CD: string;
	FRA19NM: string;
}

interface FireAndRescueAuthorityProperties2022 {
	FRA22CD: string;
	FRA22NM: string;
}

interface FireAndRescueAuthorityProperties2023 {
	FRA23CD: string;
	FRA23NM: string;
}

interface FireAndRescueAuthorityProperties2024 {
	FRA24CD: string;
	FRA24NM: string;
}

interface IntegratedCareBoardProperties2022 {
	ICB22CD: string;
	ICB22NM: string;
}

interface LocalHealthBoardProperties2020 {
	LHB20CD: string;
	LHB20NM: string;
}

interface LocalHealthBoardProperties2022 {
	LHB22CD: string;
	LHB22NM: string;
}

interface LocalPlanningAuthorityProperties2020 {
	LPA19CD: string;
	LPA19NM: string;
}

interface LocalPlanningAuthorityProperties2021 {
	LPA21CD: string;
	LPA21NM: string;
}

interface LocalPlanningAuthorityProperties2022 {
	LPA22CD: string;
	LPA22NM: string;
}

interface LocalPlanningAuthorityProperties2023 {
	LPA23CD: string;
	LPA23NM: string;
}

interface LocalPlanningAuthorityProperties2026 {
	LPA26CD: string;
	LPA26NM: string;
}

interface NationalParkProperties2019 {
	NPARK19CD: string;
	NPARK19NM: string;
}

interface NationalParkProperties2021 {
	NPARK21CD: string;
	NPARK21NM: string;
}

interface NationalParkProperties2022 {
	NPARK22CD: string;
	NPARK22NM: string;
}

interface NhsEnglandRegionProperties2021 {
	NHSER21CD: string;
	NHSER21NM: string;
}

interface PoliceForceAreaProperties2017 {
	pfa17cd: string;
	pfa17nm: string;
}

interface PoliceForceAreaProperties2019 {
	PFA19CD: string;
	PFA19NM: string;
}

interface PoliceForceAreaProperties2020 {
	PFA20CD: string;
	PFA20NM: string;
}

interface PoliceForceAreaProperties2021 {
	PFA21CD: string;
	PFA21NM: string;
}

interface PoliceForceAreaProperties2022 {
	PFA22CD: string;
	PFA22NM: string;
}

interface PoliceForceAreaProperties2024 {
	PFA24CD: string;
	PFA24NM: string;
}

interface RegionProperties2020 {
	RGN20CD: string;
	RGN20NM: string;
}

interface RegionProperties2021 {
	RGN21CD: string;
	RGN21NM: string;
}

interface RegionProperties2022 {
	RGN22CD: string;
	RGN22NM: string;
}

interface RegionProperties2023 {
	RGN23CD: string;
	RGN23NM: string;
}

interface RegionProperties2024 {
	RGN24CD: string;
	RGN24NM: string;
}

interface ScottishParliamentaryRegionProperties2026 {
	SPR26CD: string;
	SPR26NM: string;
}

interface SubIntegratedCareBoardLocationProperties2022 {
	SICBL22CD: string;
	SICBL22NM: string;
}

export type YearToProperties = {
	// LSOAs
	lsoa_2001: LSOAProperties2001;
	lsoa_2011: LSOAProperties2011;
	lsoa_2021: LSOAProperties2021;
	// Scottish Data Zones
	dataZone_2001: DataZoneProperties2001;
	dataZone_2011: DataZoneProperties2011;
	dataZone_ons_2011: DataZoneOnsProperties2011;
	dataZone_ni_2021: DataZoneNiProperties2021;
	dataZone_2022: DataZoneProperties2022;
	// NI Super Output Areas
	superOutputArea_2011: SuperOutputAreaProperties2011;
	// Wards
	ward_2020: WardProperties2020;
	ward_2021: WardProperties2021;
	ward_2022: WardProperties2022;
	ward_2023: WardProperties2023;
	ward_2024: WardProperties2024;
	ward_2026: WardProperties2026;
	ward_2025: WardProperties2025;
	ward_2019: WardProperties2019;
	ward_2015: WardProperties2015;
	ward_2011: WardProperties2011;
	ward_2018: WardProperties2018;
	ward_2017: WardProperties2017;
	ward_2016: WardProperties2016;
	// Local Authorities
	lad_2016: LocalAuthorityProperties2016;
	lad_2018: LocalAuthorityProperties2018;
	lad_2019: LocalAuthorityProperties2019;
	lad_2020: LocalAuthorityProperties2020;
	lad_2021: LocalAuthorityProperties2021;
	lad_2022: LocalAuthorityProperties2022;
	lad_2023: LocalAuthorityProperties2023;
	lad_2024: LocalAuthorityProperties2024;
	lad_2025: LocalAuthorityProperties2025;
	lad_2017: LocalAuthorityProperties2017;
	lad_2011: LocalAuthorityProperties2011;
	lad_2009: LocalAuthorityProperties2009;
	lad_2008: LocalAuthorityProperties2008;
	// Constituencies
	constituency_2015: ConstituencyProperties2015;
	constituency_2016: ConstituencyProperties2016;
	constituency_2017: ConstituencyProperties2017;
	constituency_2018: ConstituencyProperties2018;
	constituency_2019: ConstituencyProperties2019;
	constituency_2020: ConstituencyProperties2020;
	constituency_2021: ConstituencyProperties2021;
	constituency_2022: ConstituencyProperties2022;
	constituency_2024: ConstituencyProperties2024;
	// Countries
	country_2020: CountryProperties2020;
	country_2021: CountryProperties2021;
	country_2022: CountryProperties2022;
	country_2023: CountryProperties2023;
	country_2024: CountryProperties2024;
	country_2025: CountryProperties2025;
	// Local planning authorities
	localPlanningAuthority_2019: LocalPlanningAuthorityProperties2019;
	// Regions
	region_2025: RegionProperties2025;
	// Counties and unitary authorities
	countyAndUnitaryAuthority_2025: CountyAndUnitaryAuthorityProperties2025;
	// Integrated care boards
	integratedCareBoard_2023: IntegratedCareBoardProperties2023;
	integratedCareBoard_2026: IntegratedCareBoardProperties2026;
	// Middle layer super output areas
	msoa_2001: MSOAProperties2001;
	msoa_2011: MSOAProperties2011;
	msoa_2021: MSOAProperties2021;
	communitySafetyPartnership_2023: CommunitySafetyPartnershipProperties2023;
	policeForceArea_2023: PoliceForceAreaProperties2023;
	combinedAuthority_2025: CombinedAuthorityProperties2025;
	ceremonialCounty_2025: CeremonialCountyProperties2025;
	itl1_2018: Itl1Properties2018;
	itl2_2018: Itl2Properties2018;
	itl3_2018: Itl3Properties2018;
	itl1_2021: Itl1Properties2021;
	itl2_2021: Itl2Properties2021;
	itl3_2021: Itl3Properties2021;
	itl1_2025: Itl1Properties2025;
	itl2_2025: Itl2Properties2025;
	itl3_2025: Itl3Properties2025;
	majorTownAndCity_2015: MajorTownAndCityProperties2015;
	builtUpArea_2024: BuiltUpAreaProperties2024;
	builtUpArea_2022: BuiltUpAreaProperties2022;
	builtUpArea_2011: BuiltUpAreaProperties2011;
	scottishParliamentaryConstituency_2021: ScottishParliamentaryConstituencyProperties2021;
	scottishParliamentaryConstituency_2022: ScottishParliamentaryConstituencyProperties2022;
	scottishParliamentaryConstituency_2026: ScottishParliamentaryConstituencyProperties2026;
	scottishParliamentaryConstituency_2016: ScottishParliamentaryConstituencyProperties2016;
	scottishParliamentaryRegion_2022: ScottishParliamentaryRegionProperties2022;
	seneddConstituency_2026: SeneddConstituencyProperties2026;
	seneddConstituency_2022: SeneddConstituencyProperties2022;
	seneddElectoralRegion_2022: SeneddElectoralRegionProperties2022;
	localHealthBoard_2023: LocalHealthBoardProperties2023;
	nhsEnglandRegion_2022: NhsEnglandRegionProperties2022;
	nhsEnglandRegion_2024: NhsEnglandRegionProperties2024;
	subIntegratedCareBoardLocation_2026: SubIntegratedCareBoardLocationProperties2026;
	clinicalCommissioningGroup_2019: ClinicalCommissioningGroupProperties2019;
	clinicalCommissioningGroup_2020: ClinicalCommissioningGroupProperties2020;
	clinicalCommissioningGroup_2021: ClinicalCommissioningGroupProperties2021;
	localEnterprisePartnership_2020: LocalEnterprisePartnershipProperties2020;
	localEnterprisePartnership_2021: LocalEnterprisePartnershipProperties2021;
	localEnterprisePartnership_2022: LocalEnterprisePartnershipProperties2022;
	fireAndRescueAuthority_2021: FireAndRescueAuthorityProperties2021;
	nationalPark_2020: NationalParkProperties2020;
	countyElectoralDivision_2017: CountyElectoralDivisionProperties2017;
	countyElectoralDivision_2023: CountyElectoralDivisionProperties2023;
	countyElectoralDivision_2025: CountyElectoralDivisionProperties2025;
	districtElectoralArea_2012: DistrictElectoralAreaProperties2012;
	londonAssemblyConstituency_2018: LondonAssemblyConstituencyProperties2018;
	travelToWorkArea_2011: TravelToWorkAreaProperties2011;
	parish_2024: ParishProperties2024;
	parish_2025: ParishProperties2025;
	parish_2026: ParishProperties2026;
	parish_2023: ParishProperties2023;
	parish_2022: ParishProperties2022;
	parish_2021: ParishProperties2021;
	parish_2019: ParishProperties2019;
	combinedAuthority_2021: CombinedAuthorityProperties2021;
	combinedAuthority_2022: CombinedAuthorityProperties2022;
	combinedAuthority_2023: CombinedAuthorityProperties2023;
	communitySafetyPartnership_2017: CommunitySafetyPartnershipProperties2017;
	communitySafetyPartnership_2019: CommunitySafetyPartnershipProperties2019;
	communitySafetyPartnership_2020: CommunitySafetyPartnershipProperties2020;
	communitySafetyPartnership_2021: CommunitySafetyPartnershipProperties2021;
	communitySafetyPartnership_2022: CommunitySafetyPartnershipProperties2022;
	countyAndUnitaryAuthority_2019: CountyAndUnitaryAuthorityProperties2019;
	countyAndUnitaryAuthority_2020: CountyAndUnitaryAuthorityProperties2020;
	countyAndUnitaryAuthority_2021: CountyAndUnitaryAuthorityProperties2021;
	countyAndUnitaryAuthority_2022: CountyAndUnitaryAuthorityProperties2022;
	countyAndUnitaryAuthority_2023: CountyAndUnitaryAuthorityProperties2023;
	countyAndUnitaryAuthority_2024: CountyAndUnitaryAuthorityProperties2024;
	countyElectoralDivision_2024: CountyElectoralDivisionProperties2024;
	countyElectoralDivision_2026: CountyElectoralDivisionProperties2026;
	fireAndRescueAuthority_2017: FireAndRescueAuthorityProperties2017;
	fireAndRescueAuthority_2019: FireAndRescueAuthorityProperties2019;
	fireAndRescueAuthority_2022: FireAndRescueAuthorityProperties2022;
	fireAndRescueAuthority_2023: FireAndRescueAuthorityProperties2023;
	fireAndRescueAuthority_2024: FireAndRescueAuthorityProperties2024;
	integratedCareBoard_2022: IntegratedCareBoardProperties2022;
	localHealthBoard_2020: LocalHealthBoardProperties2020;
	localHealthBoard_2022: LocalHealthBoardProperties2022;
	localPlanningAuthority_2020: LocalPlanningAuthorityProperties2020;
	localPlanningAuthority_2021: LocalPlanningAuthorityProperties2021;
	localPlanningAuthority_2022: LocalPlanningAuthorityProperties2022;
	localPlanningAuthority_2023: LocalPlanningAuthorityProperties2023;
	localPlanningAuthority_2026: LocalPlanningAuthorityProperties2026;
	nationalPark_2019: NationalParkProperties2019;
	nationalPark_2021: NationalParkProperties2021;
	nationalPark_2022: NationalParkProperties2022;
	nhsEnglandRegion_2021: NhsEnglandRegionProperties2021;
	policeForceArea_2017: PoliceForceAreaProperties2017;
	policeForceArea_2019: PoliceForceAreaProperties2019;
	policeForceArea_2020: PoliceForceAreaProperties2020;
	policeForceArea_2021: PoliceForceAreaProperties2021;
	policeForceArea_2022: PoliceForceAreaProperties2022;
	policeForceArea_2024: PoliceForceAreaProperties2024;
	region_2020: RegionProperties2020;
	region_2021: RegionProperties2021;
	region_2022: RegionProperties2022;
	region_2023: RegionProperties2023;
	region_2024: RegionProperties2024;
	scottishParliamentaryRegion_2026: ScottishParliamentaryRegionProperties2026;
	subIntegratedCareBoardLocation_2022: SubIntegratedCareBoardLocationProperties2022;
};

export type Properties = ValueOf<YearToProperties>;

type KeysOfUnion<T> = T extends any ? keyof T : never;

export type PropertyKeys = KeysOfUnion<Properties>;

/** A ring of [lon, lat] positions. */
type Ring = number[][];

export type PolygonGeometry = {
	type: "Polygon";
	coordinates: Ring[];
};

export type MultiPolygonGeometry = {
	type: "MultiPolygon";
	coordinates: Ring[][];
};

/**
 * Boundary files carry both shapes: islands and detached parts arrive as
 * MultiPolygon, so callers must discriminate on `type` rather than assume.
 */
export type BoundaryGeometry = PolygonGeometry | MultiPolygonGeometry;

interface BaseFeature {
	type: "Feature";
	id: number;
	/**
	 * Null for a collection loaded from a release's properties sidecar rather
	 * than its geometry. Every chart aggregates over its vintage by code
	 * alone, so most vintages are held that way; only the one being drawn
	 * carries coordinates. Read area and extent through the helpers in
	 * `helpers/boundaryDerived.ts`, which use the compiled values.
	 */
	geometry: BoundaryGeometry | null;
}

export type Feature = BoundaryGeojson["features"][0];
export type Features = BoundaryGeojson["features"];

export type BoundaryGeojsonFeature<
	Y extends keyof YearToProperties = keyof YearToProperties,
> = BaseFeature & {
	properties: YearToProperties[Y];
};

export interface BoundaryGeojson<
	Y extends keyof YearToProperties = keyof YearToProperties,
> {
	crs: {
		type: string;
		properties: {
			name: string;
		};
	};
	features: BoundaryGeojsonFeature<Y>[];
	type: "FeatureCollection";
}

export interface LocationBounds {
	lad_codes: string[];
	bounds: [number, number, number, number];
}

/**
 * Safely read a dynamic string property from a GeoJSON feature.
 * The property union (WardProperties*, LADProperties*, etc.) has no index
 * signature, so direct bracket access is a type error. Centralising the cast
 * here keeps all unsafe access in one auditable place.
 */
export function getFeatureProp(
	properties: Properties,
	key: string,
): string | undefined {
	// Double cast needed: no index signature on the property interfaces
	return (properties as unknown as Record<string, string | undefined>)[key];
}

/**
 * The outer ring of each part of a boundary geometry, ignoring holes. Polygon
 * and MultiPolygon nest their positions differently, so callers that only need
 * the outlines should go through here rather than reach into `coordinates`.
 */
export function outerRings(geometry: BoundaryGeometry): number[][][] {
	return geometry.type === "MultiPolygon"
		? geometry.coordinates.map((polygon) => polygon[0])
		: geometry.coordinates.slice(0, 1);
}
