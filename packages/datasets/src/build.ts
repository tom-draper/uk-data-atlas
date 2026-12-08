/**
 * Build-only exports: source readers and parsers used by the data pipeline,
 * scripts and tests. Kept out of the main entry so the web app's bundle does
 * not include them.
 */
export * from "./politics/referendums/brexit-constituency/source.ts";
export * from "./politics/referendums/brexit/source.ts";
export * from "./transport/vehicles/car-availability/source.ts";
export * from "./education/schools/school-performance-disadvantage/source.ts";
export * from "./education/schools/school-performance/source.ts";
export * from "./environment/air-quality/air-quality/source.ts";
export * from "./environment/emissions/ghg-emissions/source.ts";
export * from "./environment/waste/waste/source.ts";
export * from "./transport/vehicles/electric-vehicle-chargers/source.ts";
export * from "./society/poverty/child-poverty/source.ts";
export * from "./economy/labour-market/claimant-count/source.ts";
export * from "./economy/labour-market/claimant-count-history/source.ts";
export * from "./society/crime-and-justice/crime/source.ts";
export * from "./politics/general-elections/general-election/source.ts";
export * from "./politics/local-elections/local-election/source.ts";
export * from "./population/ethnicity-and-identity/ethnicity/source.ts";
export * from "./society/poverty/fuel-poverty/source.ts";
export * from "./data/gazetteer/loader.ts";
export * from "./health/health-status/general-health/source.ts";
export * from "./politics/general-elections/historical-general-election/source.ts";
export * from "./housing/homelessness/homelessness/source.ts";
export * from "./housing/prices-and-affordability/house-price/source.ts";
export * from "./housing/housing-stock/housing-tenure/source.ts";
export * from "./economy/labour-market/jobs/source.ts";
export * from "./health/life-expectancy/life-expectancy/source.ts";
export * from "./health/life-expectancy/life-expectancy/seriesSource.ts";
export * from "./data/new-datasets/loader.ts";
export * from "./population/population-estimates/population-constituency/source.ts";
export * from "./population/population-estimates/smallAreaSource.ts";
export * from "./population/population-estimates/population/nationSource.ts";
export * from "./population/population-estimates/population/source.ts";
export * from "./population/population-estimates/population/ukLoader.ts";
export * from "./population/population-estimates/population/ukSource.ts";
export * from "./health/health-status/public-health/source.ts";
export * from "./education/schools/pupil-absence/source.ts";
export * from "./education/qualifications/qualification/source.ts";
export * from "./transport/road-safety/road-collisions/source.ts";
export * from "./society/deprivation/simd/source.ts";
export * from "./transport/commuting/travel-to-work/source.ts";
export * from "./economy/labour-market/unemployment/source.ts";
export * from "./society/deprivation/wimd/source.ts";
export * from "./helpers/parseCsv.ts";
export * from "./declaration/nationCensus/details.ts";
