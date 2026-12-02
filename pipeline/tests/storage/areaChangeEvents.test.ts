import assert from "node:assert/strict";
import { test } from "vitest";
import {
	buildAreaChangeEvents,
	legalDateRates,
	selectIdentityCrosswalks,
	writeAreaChangeEvents,
} from "../../src/storage/areaChangeEvents";
import { parseLegalDates } from "../../src/storage/legalDates";
import { edge, fixture } from "./areaChangeFixture";

test("a publisher's lookup that declares no purpose is an identity crosswalk", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 1, 2, NULL)",
	).run();
	db.prepare(
		"INSERT INTO crosswalk VALUES (2, 'derived', 'area-overlap', NULL, 2, 3, NULL)",
	).run();
	db.prepare(
		"INSERT INTO crosswalk VALUES (3, 'membership', 'clean-containment', 'membership', 1, 3, NULL)",
	).run();
	edge(db, 1, v("2020", "A"), v("2021", "A"));
	assert.deepEqual(
		selectIdentityCrosswalks(db).map((crosswalk) => crosswalk.id),
		[1],
	);
});

test("a lookup to a planned release, which has no edition, is not a change", () => {
	const { db, v } = fixture();
	db.exec(`
		INSERT INTO area_release VALUES (4, 'ward', '2027-planned');
		INSERT INTO area VALUES (100, 1, 'PLANNED-AC');
		INSERT INTO area_version VALUES (100, 100, 4, 'Planned', 1);
		INSERT INTO crosswalk VALUES (1, 'planned', 'official-lookup', NULL, 3, 4, NULL);
	`);
	edge(db, 1, v("2022", "A"), 100);
	edge(db, 1, v("2022", "C"), 100);
	assert.deepEqual(selectIdentityCrosswalks(db), []);
});

test("an extent-continuity crosswalk's realigned and redrawn areas become events", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'continuity', 'extent-continuity', 'identity', 1, 2, ?)",
	).run(
		JSON.stringify({
			continuity: {
				changedExtent: [{ code: "C" }, { code: "D" }],
				// B moved by a street into B2; C kept its code and was matched.
				realigned: [
					{ code: "B", successor: "B2" },
					{ code: "C", successor: "C" },
				],
			},
		}),
	);
	edge(db, 1, v("2020", "A"), v("2021", "A"));
	const events = buildAreaChangeEvents(db).map(({ change }) => ({
		kind: change.kind,
		realigned: change.realigned,
		from: change.from.map((area) => area.code),
		to: change.to.map((area) => area.code),
	}));
	assert.deepEqual(events, [
		{ kind: "recoded", realigned: true, from: ["B"], to: ["B2"] },
		{ kind: "redrawn", realigned: true, from: ["C"], to: ["C"] },
		// D changed extent and no successor is claimed.
		{ kind: "redrawn", realigned: false, from: ["D"], to: ["D"] },
	]);
});

test("the tables hold the realigned flag, and the view shows it", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'continuity', 'extent-continuity', 'identity', 1, 2, ?)",
	).run(
		JSON.stringify({
			continuity: { realigned: [{ code: "B", successor: "B2" }] },
		}),
	);
	edge(db, 1, v("2020", "A"), v("2021", "A"));
	const counts = writeAreaChangeEvents(db);
	assert.deepEqual(Object.fromEntries(counts), { recoded: 1 });
	assert.deepEqual(
		db
			.prepare(
				"SELECT kind, realigned, side, code FROM v_area_change ORDER BY side, code",
			)
			.all()
			.map((row) => ({ ...row })),
		[
			{ kind: "recoded", realigned: 1, side: "from", code: "B" },
			{ kind: "recoded", realigned: 1, side: "to", code: "B2" },
		],
	);
});

const summary = (events: ReturnType<typeof buildAreaChangeEvents>) =>
	events.map(({ change, basis, source }) => ({
		kind: change.kind,
		realigned: change.realigned,
		basis,
		source,
		from: change.from.map((area) => area.code),
		to: change.to.map((area) => area.code),
	}));

test("a lookup's merge is an official-lookup event and a continuity recode beside it keeps its own basis", () => {
	const { db, v } = fixture();
	// The publisher's lookup says C and D became E; it says nothing of B2.
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	// The extent-continuity crosswalk of the same pair keeps A and B2 whole.
	db.prepare(
		"INSERT INTO crosswalk VALUES (2, 'continuity', 'extent-continuity', 'identity', 2, 3, ?)",
	).run(
		JSON.stringify({
			continuity: { changedExtent: [{ code: "A" }] },
		}),
	);
	edge(db, 2, v("2021", "A"), v("2022", "A"));
	edge(db, 2, v("2021", "B2"), v("2022", "B2"));
	assert.deepEqual(summary(buildAreaChangeEvents(db)), [
		{
			kind: "redrawn",
			realigned: false,
			basis: "extent-continuity",
			source: "crosswalk",
			from: ["A"],
			to: ["A"],
		},
		{
			kind: "merged",
			realigned: false,
			basis: "official-lookup",
			source: "crosswalk",
			from: ["C", "D"],
			to: ["E"],
		},
	]);
});

test("an extent-continuity rename joins a lookup's links without hiding them", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 1, 2, NULL)",
	).run();
	edge(db, 1, v("2020", "A"), v("2021", "A"));
	edge(db, 1, v("2020", "C"), v("2021", "C"));
	// The lookup does not list B, which kept its extent and took the code B2.
	db.prepare(
		"INSERT INTO crosswalk VALUES (2, 'continuity', 'extent-continuity', 'identity', 1, 2, ?)",
	).run(JSON.stringify({ continuity: {} }));
	edge(db, 2, v("2020", "B"), v("2021", "B2"));
	edge(db, 2, v("2020", "A"), v("2021", "A"));
	const events = summary(buildAreaChangeEvents(db));
	assert.deepEqual(events, [
		{
			kind: "recoded",
			realigned: false,
			basis: "extent-continuity",
			source: "crosswalk",
			from: ["B"],
			to: ["B2"],
		},
	]);
});

test("the tables hold the basis, and the view shows it", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	writeAreaChangeEvents(db);
	assert.deepEqual(
		db
			.prepare("SELECT DISTINCT kind, basis FROM v_area_change")
			.all()
			.map((row) => ({ ...row })),
		[{ kind: "merged", basis: "official-lookup" }],
	);
	assert.throws(() =>
		db.prepare("UPDATE area_change_event SET basis = 'guess'").run(),
	);
});

test("an event matched to the Code History Database has its legal date, and keeps its edition date", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	writeAreaChangeEvents(
		db,
		parseLegalDates(
			"predecessor,successor,date,entity\nC,E,2022-04-01,E05\nD,E,2022-04-01,E05",
			"code,introduced,terminated,entity",
		),
	);
	assert.deepEqual(
		db
			.prepare(
				"SELECT DISTINCT kind, effective_date, date_basis, edition_date FROM v_area_change",
			)
			.all()
			.map((row) => ({ ...row })),
		[
			{
				kind: "merged",
				effective_date: "2022-04-01",
				date_basis: "legal",
				edition_date: "2022-12-01",
			},
		],
	);
	assert.throws(() =>
		db.prepare("UPDATE area_change_event SET date_basis = 'guess'").run(),
	);
});

test("an event with no match, or a match outside its editions, keeps its edition date", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	const events = (changes: string) =>
		buildAreaChangeEvents(
			db,
			parseLegalDates(
				`predecessor,successor,date,entity\n${changes}`,
				"code,introduced,terminated,entity",
			),
		).map((event) => [event.effectiveDate, event.dateBasis]);
	assert.deepEqual(events("C,X,2022-04-01,E05"), [["2022-12-01", "edition"]]);
	assert.deepEqual(events("C,E,2009-01-01,E05"), [["2022-12-01", "edition"]]);
	assert.deepEqual(events("C,E,2023-02-01,E05"), [["2022-12-01", "edition"]]);
});

test("without a Code History Database every event keeps its edition date", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	writeAreaChangeEvents(db);
	assert.deepEqual(
		db
			.prepare(
				"SELECT DISTINCT effective_date, date_basis, edition_date FROM v_area_change",
			)
			.all()
			.map((row) => ({ ...row })),
		[
			{
				effective_date: "2022-12-01",
				date_basis: "edition",
				edition_date: "2022-12-01",
			},
		],
	);
});

test("the legal date rate counts events by geography", () => {
	const { db, v } = fixture();
	db.prepare(
		"INSERT INTO crosswalk VALUES (1, 'lookup', 'official-lookup', NULL, 2, 3, NULL)",
	).run();
	edge(db, 1, v("2021", "C"), v("2022", "E"));
	edge(db, 1, v("2021", "D"), v("2022", "E"));
	assert.deepEqual(legalDateRates(db), []);
	writeAreaChangeEvents(
		db,
		parseLegalDates(
			"predecessor,successor,date,entity\nC,E,2022-04-01,E05",
			"code,introduced,terminated,entity",
		),
	);
	assert.deepEqual(legalDateRates(db), [
		{ geography: "ward", events: 1, legal: 1 },
	]);
});

test("a postcode overlap between editions links the change a publisher replacement would only end and create", () => {
	const { db, v } = fixture();
	db.exec(`
		UPDATE geography SET slug = 'seneddConstituency';
		UPDATE area_release SET geography = 'seneddConstituency';
		UPDATE area_release SET release = '2022-12-w-bgc' WHERE id = 1;
		UPDATE area_release SET release = '2026-05-w-bgc' WHERE id = 2;
		UPDATE boundary_release_edition SET edition_from = '2022-12-01' WHERE release_id = 1;
		UPDATE boundary_release_edition SET edition_from = '2026-05-01' WHERE release_id = 2;
		INSERT INTO crosswalk VALUES (1, 'overlap', 'postcode-overlap', NULL, 1, 2, NULL);
	`);
	edge(db, 1, v("2020", "B"), v("2021", "B2"));
	const dates = parseLegalDates(
		"predecessor,successor,date\n",
		"code,introduced,terminated\nB2,2026-05-07,\n",
	);
	assert.deepEqual(
		buildAreaChangeEvents(db, dates).map((event) => [
			event.change.kind,
			event.change.from[0]?.code,
			event.change.to[0]?.code,
			event.change.links.length,
			event.basis,
			event.effectiveDate,
			event.dateBasis,
		]),
		[
			[
				"recoded",
				"B",
				"B2",
				1,
				"postcode-overlap",
				"2026-05-01",
				"edition",
			],
		],
	);
	db.exec("UPDATE crosswalk SET method = 'official-lookup' WHERE id = 1");
	assert.deepEqual(
		buildAreaChangeEvents(db).map((event) => [
			event.change.kind,
			event.source,
		]),
		[["recoded", "crosswalk"]],
	);
});
