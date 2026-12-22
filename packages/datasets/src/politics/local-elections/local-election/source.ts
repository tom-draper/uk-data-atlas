import Papa from "papaparse";
import type {
	LocalElectionDataset,
	LocalElectionExcludedWard,
	LocalElectionWardData,
} from "../../../types/elections.ts";
import type {
	DirectPart,
	DirectRecord,
} from "../../../declaration/statistics.ts";
import { PARTY_INFO } from "../../parties.ts";
import { parseNullableNum, parseNum } from "../../../helpers/parseNumber.ts";
import {
	type ElectionTableSourceConfig,
	type DemocracyClubElectionSourceConfig,
	ELECTION_SOURCES,
} from "./config.ts";

/**
 * The party each source label is counted under. The House of Commons Library
 * uses short names from 2021 to 2024 and full names in 2025, as Democracy Club
 * does to 2019. Any other label, including local parties, residents'
 * associations and the Liberal Party (distinct from the Liberal Democrats), is
 * counted as OTHER.
 */
const PARTY_CODES: Record<string, string> = {
	CON: "CON",
	LAB: "LAB",
	LD: "LD",
	GREEN: "GREEN",
	REF: "REF",
	IND: "IND",
	UKIP: "UKIP",
	PC: "PC",
	"Conservative and Unionist Party": "CON",
	"Labour Party": "LAB",
	"Labour and Co-operative Party": "LAB",
	"Liberal Democrats": "LD",
	"Green Party": "GREEN",
	"Reform UK": "REF",
	Independent: "IND",
	"UK Independence Party (UKIP)": "UKIP",
	"Plaid Cymru - The Party of Wales": "PC",
};

const partyCode = (label: string) => PARTY_CODES[label.trim()] ?? "OTHER";

type TableRow = Record<string, string | undefined>;

type SheetRow = ReadonlyMap<number, string>;

type WardIdentityFields = { code?: string; name: string; ladName: string };

type Candidate = { party: string; votes: number; elected?: boolean };

const isWardCode = (code: string) => /^[EW](05|58)\d{6}$/.test(code);

/**
 * Names compared for an exact match, ignoring case, punctuation and ONS's
 * ", City of" suffix: the 2023 workbook writes "St. Johns" and "Kingston Upon
 * Hull" where ONS writes "St John's" and "Kingston upon Hull, City of". This is
 * not a fuzzy match.
 */
export const matchingName = (name: string) =>
	name
		.toLowerCase()
		.replace(/,\s*(city|county) of$/, "")
		.replace(/&/g, " and ")
		.replace(/['’.]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

/**
 * Votes as the House of Commons Library counts them for vote share: in each
 * ward, only each party's highest-polling candidate counts, so a party that
 * fields a full slate in a multi-member ward is not counted several times over.
 * A named party's labels form one slate, so Labour and Labour and Co-operative
 * candidates count once between them, and independents are treated as one.
 * Every other label is its own party. The winner is the party of the
 * highest-polling candidate.
 */
export const effectiveVotes = (candidates: Candidate[]) => {
	const top = new Map<string, { code: string; votes: number }>();
	for (const candidate of candidates) {
		const code = partyCode(candidate.party);
		const slate = code === "OTHER" ? `OTHER:${candidate.party}` : code;
		top.set(slate, {
			code,
			votes: Math.max(top.get(slate)?.votes ?? 0, candidate.votes),
		});
	}
	const partyVotes: Record<string, number> = {};
	let totalVotes = 0;
	let winner = { party: "OTHER", votes: 0 };
	for (const { code, votes } of top.values()) {
		partyVotes[code] = (partyVotes[code] ?? 0) + votes;
		totalVotes += votes;
		if (votes > winner.votes) winner = { party: code, votes };
	}
	// In the party list's order, so every ward lists parties the same way.
	const ordered = Object.fromEntries(
		[...PARTY_INFO.map(({ key }) => key), ...Object.keys(partyVotes)]
			.filter((key, index, keys) => keys.indexOf(key) === index)
			.filter((key) => key in partyVotes)
			.map((key) => [key, partyVotes[key]]),
	);
	if (totalVotes === 0) {
		// An uncontested ward has no votes; its winner is whoever was elected.
		const elected = candidates.find((candidate) => candidate.elected);
		if (elected) winner = { party: partyCode(elected.party), votes: 0 };
	}
	return { partyVotes: ordered, totalVotes, winner: winner.party };
};

/** Parses a worksheet rendered as CSV, starting at its header row. */
const parseSheet = (text: string, headerField: string) => {
	const lines = text.split("\n");
	const headerIndex = lines.findIndex((line) => line.includes(headerField));
	if (headerIndex === -1) {
		throw new Error(`No header row containing "${headerField}"`);
	}
	return Papa.parse<TableRow>(lines.slice(headerIndex).join("\n"), {
		header: true,
		skipEmptyLines: true,
		transformHeader: (header) => header.trim(),
	}).data;
};

/**
 * Builds the same table rows directly from worksheet cells, avoiding a CSV
 * rendering and a second parse for the House of Commons workbooks.
 */
const parseSheetRows = (
	readRows: (visit: (row: SheetRow) => void) => Promise<void>,
	headerField: string,
) => {
	let headers: ReadonlyMap<number, string> | undefined;
	const rows: TableRow[] = [];
	return readRows((cells) => {
		if (!headers) {
			if (
				![...cells.values()].some((value) =>
					value.includes(headerField),
				)
			)
				return;
			headers = new Map(
				[...cells].map(([column, value]) => [column, value.trim()]),
			);
			return;
		}
		if (cells.size === 0) return;
		rows.push(
			Object.fromEntries(
				[...headers].map(([column, header]) => [
					header,
					cells.get(column),
				]),
			),
		);
	}).then(() => {
		if (!headers)
			throw new Error(`No header row containing "${headerField}"`);
		return rows;
	});
};

const cell = (row: TableRow, field: string | undefined) =>
	field ? (row[field] ?? "").trim() : "";

/** The official ward codes of one release, keyed by authority and ward name. */
export const wardCodesByName = (
	geojson: string,
	fields: NonNullable<ElectionTableSourceConfig["wardList"]>,
) => {
	const codes = new Map<string, string[]>();
	for (const match of geojson.matchAll(/"properties":(\{[^{}]*\})/g)) {
		const properties = JSON.parse(match[1]) as Record<string, unknown>;
		const code = properties[fields.code];
		if (typeof code !== "string") continue;
		const key = `${matchingName(String(properties[fields.ladName]))}|${matchingName(String(properties[fields.name]))}`;
		codes.set(key, [...(codes.get(key) ?? []), code]);
	}
	return codes;
};

/**
 * Builds one year from the House of Commons Library workbook. Each ward's
 * identity, electorate and turnout come from the ward worksheet and its votes
 * from the candidate worksheet, because the ward worksheet counts only named
 * parties in some years and stores some minor-party votes as booleans in
 * others.
 */
export const parseLocalElectionTable = (
	wardText: string,
	candidateText: string,
	config: ElectionTableSourceConfig,
	wardList?: Map<string, string[]>,
): LocalElectionDataset =>
	parseLocalElectionRows(
		parseSheet(wardText, config.fields.name),
		parseSheet(candidateText, config.candidates.fields.name),
		config,
		wardList,
	);

const parseLocalElectionRows = (
	wardRows: TableRow[],
	candidateRows: TableRow[],
	config: ElectionTableSourceConfig,
	wardList?: Map<string, string[]>,
): LocalElectionDataset => {
	const { fields, candidates: candidateSheet } = config;
	const excludedWards: LocalElectionExcludedWard[] = [];
	const remap = (code: string) => config.wardCodeMap?.[code] ?? code;

	// A workbook with codes is joined on code, and one without on authority
	// and ward name. The two worksheets can spell a ward differently.
	const keyFor = (row: TableRow, sheetFields: WardIdentityFields) =>
		sheetFields.code
			? remap(cell(row, sheetFields.code))
			: `${matchingName(cell(row, sheetFields.ladName))}|${matchingName(cell(row, sheetFields.name))}`;

	const candidatesByWard = new Map<
		string,
		Array<Candidate & { name: string }>
	>();
	for (const row of candidateRows) {
		if (!cell(row, candidateSheet.fields.name)) continue;
		const key = keyFor(row, candidateSheet.fields);
		candidatesByWard.set(key, [
			...(candidatesByWard.get(key) ?? []),
			{
				name: matchingName(cell(row, candidateSheet.fields.name)),
				party: cell(row, candidateSheet.fields.party),
				votes: parseNum(row[candidateSheet.fields.votes]),
			},
		]);
	}

	const populatedWardRows = wardRows.filter(
		(row) => cell(row, fields.name) && cell(row, fields.name) !== "NA",
	);
	// The 2022 workbook gives two different wards the same code, so a code
	// that names more than one ward in the ward worksheet identifies neither.
	const wardNamesByCode = new Map<string, Set<string>>();
	if (fields.code) {
		for (const row of populatedWardRows) {
			const code = remap(cell(row, fields.code));
			wardNamesByCode.set(
				code,
				(wardNamesByCode.get(code) ?? new Set()).add(
					matchingName(cell(row, fields.name)),
				),
			);
		}
	}

	const results: Record<string, string> = {};
	const data: Record<string, LocalElectionWardData> = {};
	for (const row of populatedWardRows) {
		const wardName = cell(row, fields.name);
		const ladName = cell(row, fields.ladName);
		const exclude = (reason: LocalElectionExcludedWard["reason"]) =>
			excludedWards.push({
				wardName,
				ladName,
				...(fields.code ? { wardCode: cell(row, fields.code) } : {}),
				reason,
			});

		let wardCode: string;
		if (fields.code) {
			wardCode = remap(cell(row, fields.code));
			if (!isWardCode(wardCode)) {
				exclude("no-ward-code");
				continue;
			}
			if ((wardNamesByCode.get(wardCode)?.size ?? 0) > 1) {
				exclude("code-shared-by-wards");
				continue;
			}
		} else {
			const matches =
				wardList?.get(
					`${matchingName(ladName)}|${matchingName(wardName)}`,
				) ?? [];
			if (matches.length !== 1) {
				exclude(
					matches.length === 0
						? "name-not-in-ward-list"
						: "name-ambiguous",
				);
				continue;
			}
			wardCode = matches[0];
		}

		// Where the candidate worksheet also gives this code to another ward,
		// as it gives Llanelwedd's to Llanwddyn in 2022, keep only the candidates
		// named for this ward.
		const coded = candidatesByWard.get(keyFor(row, fields)) ?? [];
		const candidates =
			new Set(coded.map((candidate) => candidate.name)).size > 1
				? coded.filter(
						(candidate) =>
							candidate.name === matchingName(wardName),
					)
				: coded;
		if (candidates.length === 0) {
			exclude("no-candidates");
			continue;
		}
		if (data[wardCode]) {
			throw new Error(
				`${config.path}: ${wardName} and ${data[wardCode].wardName} both resolve to ${wardCode}`,
			);
		}
		const { partyVotes, totalVotes, winner } = effectiveVotes(candidates);
		const sourceWardCode = fields.code ? cell(row, fields.code) : "";
		results[wardCode] = winner;
		data[wardCode] = {
			wardCode,
			...(sourceWardCode && sourceWardCode !== wardCode
				? { sourceWardCode }
				: {}),
			wardName,
			ladName,
			ladCode: cell(row, fields.ladCode) || "Unknown",
			turnoutPercent: parseNullableNum(row[fields.turnout]),
			electorate: parseNullableNum(row[fields.electorate]),
			totalVotes,
			partyVotes,
		};
	}

	return {
		id: `local-election${config.year}`,
		type: "local-election",
		year: config.year,
		boundaryYear: config.boundaryYear,
		boundaryType: "ward",
		results,
		data,
		partyInfo: PARTY_INFO,
		wardCodes: config.wardList ? "name-matched" : "published",
		...(excludedWards.length > 0 ? { excludedWards } : {}),
	};
};

type DemocracyClubRow = Record<string, string | undefined>;

/**
 * Democracy Club's council names the authority lists spell differently, once
 * the council prefixes and suffixes are taken off.
 */
const AUTHORITY_ALIASES: Record<string, string> = {
	"Durham County Council": "County Durham",
	"Council of the Isles of Scilly": "Isles of Scilly",
	"City and County of Swansea Council": "Swansea",
	"Borough Council of King's Lynn and West Norfolk":
		"King's Lynn and West Norfolk",
};

/** A council's name without its style: "London Borough of Barnet" is Barnet. */
const authorityName = (organisation: string) =>
	AUTHORITY_ALIASES[organisation] ??
	organisation
		.replace(/^(London Borough of|Royal Borough of|City of)\s+/i, "")
		.replace(
			/\s+(Metropolitan Borough|Royal Borough|County Borough|Borough|District|City|County)?\s*Council$/i,
			"",
		);

/** The codes in a GeoJSON list, by the matching name of `name`, once each. */
const codesByName = (
	geojson: string,
	fields: { code: string; name: string; group?: string },
	clean: (name: string) => string = (name) => name,
) => {
	const codes = new Map<string, Set<string>>();
	for (const match of geojson.matchAll(/"properties":(\{[^{}]*\})/g)) {
		const properties = JSON.parse(match[1]) as Record<string, unknown>;
		const code = properties[fields.code];
		if (typeof code !== "string") continue;
		const name = matchingName(clean(String(properties[fields.name])));
		const key = fields.group
			? `${matchingName(String(properties[fields.group]))}|${name}`
			: name;
		codes.set(key, (codes.get(key) ?? new Set()).add(code));
	}
	return codes;
};

const electedCount = (rows: DemocracyClubRow[]) =>
	rows.filter((row) => row.elected === "t").length;

/** Whether a cancelled ballot elected somebody, and no more than its seats. */
const filledUncontested = (rows: DemocracyClubRow[]) => {
	const elected = electedCount(rows);
	const seats = parseNullableNum(rows[0].seats_contested);
	return (
		rows[0].cancelled_poll === "t" &&
		elected > 0 &&
		(seats === null || elected <= seats)
	);
};

/**
 * Builds one year from Democracy Club's candidate export for a polling day.
 * Each local ballot in England and Wales is one ward or county division, coded
 * by the GSS code Democracy Club gives it. County divisions without one are
 * coded from the division list by exact county and division name. Where a
 * ward has both its scheduled ballot and a by-election, the scheduled one is
 * kept. An uncontested ballot has no votes and is won by its elected
 * candidates; a contested one missing any candidate's votes is left out. A
 * cancelled ballot that elected nobody was postponed, so it has no result for
 * the polling day and is left out too. One marking more candidates elected than
 * it had seats didn't fill them: the ward's later uncontested ballot, which did,
 * stands in for it, and without one the ward is left out.
 */
export const parseDemocracyClubLocalElection = (
	text: string,
	config: DemocracyClubElectionSourceConfig,
	lists: {
		authorities: string[];
		divisions?: string;
	},
): LocalElectionDataset => {
	const authorities = new Map<string, Set<string>>();
	for (const [index, list] of config.authorityLists.entries())
		for (const [name, codes] of codesByName(lists.authorities[index], list))
			if (!authorities.has(name)) authorities.set(name, codes);
	const authorityCode = (organisation: string) => {
		const codes = authorities.get(
			matchingName(authorityName(organisation)),
		);
		if (codes?.size !== 1)
			throw new Error(
				`No single authority code for "${organisation}" in ${config.year}`,
			);
		return [...codes][0];
	};
	const divisions =
		config.divisionList && lists.divisions
			? codesByName(
					lists.divisions,
					{
						code: config.divisionList.code,
						name: config.divisionList.name,
						group: config.divisionList.countyName,
					},
					(name) => name.replace(/\s+ED$/, ""),
				)
			: undefined;

	const ballots = new Map<string, DemocracyClubRow[]>();
	const laterBallots = new Map<string, DemocracyClubRow[]>();
	for (const row of Papa.parse<DemocracyClubRow>(text, {
		header: true,
		skipEmptyLines: true,
	}).data) {
		if (!row.election_id?.startsWith("local.")) continue;
		const date = row.election_date ?? "";
		if (date < config.date) continue;
		const held = date === config.date ? ballots : laterBallots;
		const ballot = row.ballot_paper_id ?? "";
		held.set(ballot, [...(held.get(ballot) ?? []), row]);
	}
	/** The ward's first uncontested ballot after the polling day. */
	const uncontestedRerun = (wardCode: string) =>
		[...laterBallots.values()]
			.filter(
				(rows) =>
					rows[0].gss?.trim() === wardCode && filledUncontested(rows),
			)
			.sort(([left], [right]) =>
				(left.election_date ?? "") < (right.election_date ?? "")
					? -1
					: 1,
			)[0];

	const excludedWards: LocalElectionExcludedWard[] = [];
	const chosen = new Map<
		string,
		{ byElection: boolean; rows: DemocracyClubRow[] }
	>();
	for (const rows of ballots.values()) {
		const [first] = rows;
		const gss = first.gss?.trim() ?? "";
		const wardName = first.post_label?.trim() ?? "";
		const ladName = first.organisation_name?.trim() ?? "";
		let wardCode = gss;
		if (!gss) {
			const county = matchingName(
				ladName.replace(/\s+County Council$/, ""),
			);
			const codes = divisions?.get(`${county}|${matchingName(wardName)}`);
			if (codes?.size !== 1) {
				excludedWards.push({
					wardName,
					ladName,
					reason: codes ? "name-ambiguous" : "no-ward-code",
				});
				continue;
			}
			wardCode = [...codes][0];
		}
		// Scottish and Northern Irish councils use STV, whose first
		// preferences are not comparable with these plurality results.
		if (!wardCode.startsWith("E") && !wardCode.startsWith("W")) continue;
		const byElection = first.by_election === "t";
		const held = chosen.get(wardCode);
		if (held && (byElection || !held.byElection)) continue;
		chosen.set(wardCode, { byElection, rows });
	}

	const results: Record<string, string> = {};
	const data: Record<string, LocalElectionWardData> = {};
	for (const [wardCode, { rows: polled }] of chosen) {
		const rows =
			polled[0].cancelled_poll === "t" &&
			electedCount(polled) > 0 &&
			!filledUncontested(polled)
				? (uncontestedRerun(wardCode) ?? polled)
				: polled;
		const [first] = rows;
		const wardName = first.post_label?.trim() ?? "";
		const ladName = first.organisation_name?.trim() ?? "";
		const cancelled = first.cancelled_poll === "t";
		if (!cancelled && rows.some((row) => !row.votes_cast?.trim())) {
			excludedWards.push({
				wardName,
				ladName,
				wardCode,
				reason: "votes-missing",
			});
			continue;
		}
		if (cancelled && !filledUncontested(rows)) {
			excludedWards.push({
				wardName,
				ladName,
				wardCode,
				reason: "poll-postponed",
			});
			continue;
		}
		const candidates = rows.map((row) => ({
			party: row.party_name?.trim() ?? "",
			votes: cancelled ? 0 : parseNum(row.votes_cast),
			elected: row.elected === "t",
		}));
		const { partyVotes, totalVotes, winner } = effectiveVotes(candidates);
		results[wardCode] = winner;
		data[wardCode] = {
			wardCode,
			wardName,
			ladName,
			ladCode: authorityCode(ladName),
			electorate: null,
			totalVotes,
			turnoutPercent: null,
			partyVotes,
		};
	}
	return {
		id: `local-election${config.year}`,
		type: "local-election",
		year: config.year,
		boundaryYear: config.boundaryYear,
		boundaryType: "ward",
		results,
		data,
		partyInfo: PARTY_INFO,
		wardCodes: "published",
		...(excludedWards.length > 0 ? { excludedWards } : {}),
	};
};

export type LocalElectionReader = {
	text: (path: string) => Promise<string>;
	xlsxSheet?: (path: string, sheet: string) => Promise<string>;
	xlsxSheetRows?: (
		path: string,
		sheet: string,
		visit: (row: SheetRow) => void,
	) => Promise<void>;
};

/**
 * One year's wards as records: party votes for each party that stood, and the
 * electorate and turnout where the source publishes them. A ward published
 * under another code names that code as its parent. A ward filled without a
 * poll keeps its 0 votes, which are true of a council total, and is marked
 * uncontested so they aren't read as votes nobody cast.
 */
export const localElectionRecords = (
	dataset: LocalElectionDataset,
	withTurnout: boolean,
): DirectRecord[] =>
	Object.values(dataset.data).map((ward) => ({
		code: ward.wardCode,
		...(ward.sourceWardCode
			? { parents: { sourceWardCode: { code: ward.sourceWardCode } } }
			: {}),
		contest: {
			area_name: ward.wardName,
			authority_code: ward.ladCode,
			authority_name: ward.ladName,
			winner: dataset.results[ward.wardCode],
			...(ward.totalVotes === 0 ? { result: "Uncontested" } : {}),
		},
		values: [
			...Object.entries(ward.partyVotes).map(([party, value]) => ({
				measure: "party-votes",
				members: { party },
				value: value ?? null,
			})),
			...(withTurnout
				? [
						{ measure: "electorate", value: ward.electorate },
						{ measure: "turnout", value: ward.turnoutPercent },
					].filter(({ value }) => value !== null)
				: []),
		],
	}));

/** Every configured local election, one part per year. */
export const localElectionStatisticsParts = async (
	reader: LocalElectionReader,
): Promise<DirectPart[]> => {
	const parts: DirectPart[] = [];
	for (const config of Object.values(ELECTION_SOURCES)) {
		let dataset: LocalElectionDataset;
		if (config.source === "democracy-club") {
			dataset = parseDemocracyClubLocalElection(
				await reader.text(config.path),
				config,
				{
					authorities: await Promise.all(
						config.authorityLists.map((list) =>
							reader.text(list.path),
						),
					),
					divisions: config.divisionList
						? await reader.text(config.divisionList.path)
						: undefined,
				},
			);
		} else {
			const wardList = config.wardList
				? wardCodesByName(
						await reader.text(config.wardList.path),
						config.wardList,
					)
				: undefined;
			if (reader.xlsxSheetRows) {
				const wardRows = await parseSheetRows(
					(visit) =>
						reader.xlsxSheetRows!(config.path, config.sheet, visit),
					config.fields.name,
				);
				const candidateRows = await parseSheetRows(
					(visit) =>
						reader.xlsxSheetRows!(
							config.path,
							config.candidates.sheet,
							visit,
						),
					config.candidates.fields.name,
				);
				dataset = parseLocalElectionRows(
					wardRows,
					candidateRows,
					config,
					wardList,
				);
			} else {
				if (!reader.xlsxSheet)
					throw new Error(
						"Local election reader needs an XLSX sheet reader",
					);
				dataset = parseLocalElectionTable(
					await reader.xlsxSheet(config.path, config.sheet),
					await reader.xlsxSheet(
						config.path,
						config.candidates.sheet,
					),
					config,
					wardList,
				);
			}
		}
		parts.push({
			key: String(config.year),
			// Democracy Club, the source to 2019, too rarely records electorate
			// or turnout to use.
			records: localElectionRecords(dataset, config.year >= 2021),
			...(dataset.excludedWards?.length
				? {
						gaps: dataset.excludedWards.map((ward) => ({
							kind: "election-ward" as const,
							...ward,
						})),
					}
				: {}),
		});
	}
	return parts;
};
