import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeCompactPayload } from "@uk-data-atlas/catalogue/compactPayload";
import { readAtlasPayload } from "@uk-data-atlas/catalogue/node";
import { ageShare, medianAge } from "@uk-data-atlas/catalogue/place-facts";
import { findAtlasMap } from "../lib/atlas/pages";
import type { MapRanking, RankedArea } from "../lib/atlas/rankings";
import { convertedValues } from "../lib/conversion/server";
import { gazetteer } from "../lib/data/gazetteer/static";
import {
	loadAreaProfiles,
	loadPlaceIndex,
	placeRegions,
} from "../lib/places/load";
import {
	MEASURES,
	type CouncilRow,
	type MeasureId,
} from "../lib/relationships/measures";
import { RANKINGS_DIR } from "./map-rankings";

export const RELATIONSHIPS_PATH = join(
	process.cwd(),
	"public",
	"data",
	"datasets",
	"relationships.json",
);

type Reader = (code: string, name: string) => number | null | undefined;

/** Two-tier counties, regions and nations are ranked beside some councils. */
const COUNCIL_CODE = /^(E0[6-9]|W06|S12|N09)/;

/**
 * A ranked map's figure for a council. `period` is the year the measure's
 * label names, so a newer edition has to be relabelled before it can be used.
 */
async function ranked(
	map: string,
	period: number,
	valueOf: (area: RankedArea) => unknown = (area) => area.value,
): Promise<Reader> {
	const latest = findAtlasMap(map)?.periods[0];
	if (latest !== period)
		throw new Error(
			`${map} now ends in ${latest}. Update its year in lib/relationships/measures.ts and here.`,
		);
	const { areas } = JSON.parse(
		await readFile(join(RANKINGS_DIR, `${map}.json`), "utf8"),
	) as MapRanking;
	const byCode = new Map(areas.map((area) => [area.code, area]));
	// Barnsley and Sheffield took new codes in 2025 for a minor boundary change.
	const byName = new Map(
		areas
			.filter(({ code }) => COUNCIL_CODE.test(code))
			.map((area) => [area.name, area]),
	);
	return (code, name) => {
		const area = byCode.get(code) ?? byName.get(name);
		const value = area && valueOf(area);
		return typeof value === "number" ? value : null;
	};
}

/** A dataset's figures rebuilt for the councils in force now. */
function converted<T>(dataset: string, measure: string, year: number) {
	const values = convertedValues(
		{ dataset, measure, year },
		"localAuthority",
	);
	if (!values || !("records" in values))
		throw new Error(`${dataset} has no council figures for ${year}.`);
	return values.records as Record<string, T | undefined>;
}

const ratio = (top: number | undefined, bottom: number | undefined) =>
	top === undefined || !bottom ? null : top / bottom;

async function readers(
	codes: readonly string[],
): Promise<Record<MeasureId, Reader>> {
	const population = decodeCompactPayload(
		JSON.parse(readAtlasPayload(process.cwd(), "dataset:population-uk")),
	) as Record<
		string,
		{
			data: Record<
				string,
				{ ladName: string; total: Record<string, number> }
			>;
		}
	>;
	const residents = population["2024"]!.data;
	const residentsByName = new Map(
		Object.values(residents).map((record) => [record.ladName, record]),
	);
	const residentsOf = (code: string, name: string) =>
		(residents[code] ?? residentsByName.get(name))?.total;
	const ages =
		(read: (total: unknown) => number | null): Reader =>
		(code, name) =>
			read(residentsOf(code, name));
	const prices = converted<{ meanPrices: Record<string, number> }>(
		"house-price",
		"mean",
		2022,
	);
	const referendum = converted<{ leave: number; validVotes: number }>(
		"brexit",
		"leave",
		2016,
	);
	const profiles = await loadAreaProfiles([...codes]);
	return {
		pay: await ranked("income", 2025),
		"house-price": (code) => prices[code]?.meanPrices["2022"],
		"house-price-growth": (code) =>
			ratio(
				prices[code]?.meanPrices["2022"],
				prices[code]?.meanPrices["1995"],
			),
		affordability: await ranked("housing-affordability", 2025),
		ownership: await ranked("housing-tenure", 2021),
		"private-rent": await ranked(
			"housing-tenure",
			2021,
			({ extra }) => extra?.[1],
		),
		"council-tax": await ranked("council-tax", 2026),
		"over-65": ages((total) => ageShare(total, 65)),
		"median-age": ages(medianAge),
		"under-18": ages((total) => ageShare(total, 0, 17)),
		density: (code, name) =>
			ratio(
				Object.values(residentsOf(code, name) ?? {}).reduce(
					(sum, people) => sum + people,
					0,
				),
				profiles.get(code)?.areaKm2,
			),
		degree: await ranked("qualification", 2021),
		"child-poverty": await ranked("child-poverty", 2025),
		"life-expectancy": await ranked("life-expectancy", 2024),
		gcse: await ranked("school-performance", 2025),
		"good-health": await ranked("general-health", 2021),
		claimants: await ranked("claimant-count", 2026),
		"no-car": await ranked("car-availability", 2021),
		"home-working": await ranked(
			"travel-to-work",
			2021,
			({ extra }) => extra?.[0],
		),
		leave: (code) => {
			const votes = referendum[code];
			return votes ? (votes.leave / votes.validVotes) * 100 : null;
		},
	};
}

/** Every current council's figure for each measure, as the file's text. */
export async function serialiseRelationships() {
	const current = new Set<string>(gazetteer.currentCouncilCodes());
	const regions = await placeRegions();
	const read = await readers([...current]);
	const councils = (await loadPlaceIndex()).areas
		.filter(([code]) => current.has(code))
		.map(([code, name]): CouncilRow => {
			const region = regions.get(code);
			if (!region) throw new Error(`${name} (${code}) has no region.`);
			const values = MEASURES.map(({ id }) => {
				const value = read[id](code, name);
				return value == null ? null : Number(value.toPrecision(5));
			});
			return [code, name, region, values];
		})
		.sort(([, a], [, b]) => a.localeCompare(b, "en-GB"));
	return `${JSON.stringify(councils)}\n`;
}
