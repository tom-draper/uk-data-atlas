import {
	createCsvImportDocument,
	materialiseCustomImport,
	validateCustomImport,
} from "@/lib/data/custom/import";

describe("custom import materialisation", () => {
	it("creates a choropleth dataset and reports invalid rows", () => {
		const document = createCsvImportDocument(
			"rates.csv",
			[
				["Code", "Rate"],
				["E06000001", "12.5"],
				["E06000002", "not a number"],
			],
			0,
		);
		const { dataset, report } = materialiseCustomImport(
			"dataset-1",
			document,
			{
				kind: "choropleth",
				codeColumn: "Code",
				valueColumn: "Rate",
				boundaryType: "localAuthority",
				boundaryYear: 2024,
			},
		);

		expect(dataset).toMatchObject({
			id: "dataset-1",
			kind: "choropleth",
			boundaryYear: 2024,
			data: { E06000001: 12.5 },
		});
		expect(report).toMatchObject({
			valid: true,
			acceptedRows: 1,
			rejectedRows: 1,
			issues: [
				{
					code: "invalid-row",
					rows: [3],
					count: 1,
				},
			],
		});
	});

	it("keeps the first valid value for each resolved area and reports later rows", () => {
		const document = createCsvImportDocument(
			"rates.csv",
			[
				["Area", "Rate"],
				["E06000001", "invalid"],
				["E06000001", "10"],
				[" E06000001 ", "20"],
				["Hartlepool", "30"],
				["E06000002", "40"],
			],
			0,
		);
		const { dataset, report } = materialiseCustomImport(
			"dataset",
			document,
			{
				kind: "choropleth",
				codeColumn: "Area",
				valueColumn: "Rate",
				boundaryType: "localAuthority",
				boundaryYear: 2024,
				nameToCodes: new Map([["hartlepool", ["E06000001"]]]),
			},
		);

		expect(dataset?.data).toEqual({ E06000001: 10, E06000002: 40 });
		expect(report).toMatchObject({
			valid: true,
			acceptedRows: 2,
			rejectedRows: 3,
			issues: [
				{ code: "invalid-row", count: 1, rows: [2] },
				{ code: "duplicate-area", count: 2, rows: [4, 5] },
			],
		});
	});

	it("imports only complete, finite decimal values in a choropleth", () => {
		const document = createCsvImportDocument(
			"rates.csv",
			[
				["Code", "Rate"],
				["E06000001", "12oops"],
				["E06000002", "Infinity"],
				["E06000003", "1e999"],
				["E06000004", "0xff"],
				["E06000005", " "],
				["E06000006", "  -1.25e2 "],
				["E06000007", "0"],
			],
			0,
		);
		const plan = {
			kind: "choropleth",
			codeColumn: "Code",
			valueColumn: "Rate",
			boundaryType: "localAuthority",
			boundaryYear: 2024,
		} as const;
		const { dataset, report } = materialiseCustomImport(
			"rates",
			document,
			plan,
		);

		expect(dataset?.data).toEqual({ E06000006: -125, E06000007: 0 });
		expect(validateCustomImport(document, plan)).toEqual(report);
		expect(report).toMatchObject({
			acceptedRows: 2,
			rejectedRows: 5,
			issues: [{ code: "invalid-row", count: 5, rows: [2, 3, 4, 5, 6] }],
		});
	});

	it("skips invalid point rows and calculates the range from accepted values", () => {
		const document = createCsvImportDocument(
			"points.csv",
			[
				["Latitude", "Longitude", "Value"],
				["+90", "-180", "10"],
				["90.1", "0", "100"],
				["0", "-180.1", "100"],
				["51.5N", "-.2", "100"],
				["51.5", "-0.1", "20oops"],
				["51.5", "-0.1", "Infinity"],
				["-90", "180", ".3e2"],
			],
			0,
		);
		const plan = {
			kind: "points",
			latitudeColumn: "Latitude",
			longitudeColumn: "Longitude",
			valueColumn: "Value",
		} as const;
		const { dataset, report } = materialiseCustomImport(
			"dataset-2",
			document,
			plan,
		);

		expect(dataset).toMatchObject({
			id: "dataset-2",
			kind: "points",
			points: [
				{ lat: 90, lng: -180, value: 10 },
				{ lat: -90, lng: 180, value: 30 },
			],
			valueMin: 10,
			valueMax: 30,
		});
		expect(validateCustomImport(document, plan)).toEqual(report);
		expect(report).toMatchObject({
			acceptedRows: 2,
			rejectedRows: 5,
			issues: [{ code: "invalid-row", count: 5, rows: [3, 4, 5, 6, 7] }],
		});
	});

	it("resolves a name-matched boundary column to its code", () => {
		const { dataset } = materialiseCustomImport(
			"dataset-3",
			createCsvImportDocument(
				"named-areas.csv",
				[
					["Area", "Rate"],
					["Hartlepool", "12.5"],
				],
				0,
			),
			{
				kind: "choropleth",
				codeColumn: "Area",
				valueColumn: "Rate",
				boundaryType: "localAuthority",
				boundaryYear: 2024,
				nameToCodes: new Map([["hartlepool", ["E06000001"]]]),
			},
		);

		expect(dataset?.data).toEqual({ E06000001: 12.5 });
	});

	it("leaves off rows whose name several areas share, and says which", () => {
		const document = createCsvImportDocument(
			"wards.csv",
			[
				["Ward", "Rate"],
				["Castle", "1"],
				["Abbey", "2"],
				["castle", "3"],
				["Nowhere", "4"],
			],
			0,
		);
		const plan = {
			kind: "choropleth",
			codeColumn: "Ward",
			valueColumn: "Rate",
			boundaryType: "ward",
			boundaryYear: 2026,
			nameToCodes: new Map([
				["castle", ["E05000001", "E05000002"]],
				["abbey", ["E05000003"]],
			]),
		} as const;

		const { dataset, report } = materialiseCustomImport(
			"dataset-4",
			document,
			plan,
		);

		expect(dataset?.data).toEqual({ E05000003: 2, Nowhere: 4 });
		expect(report).toMatchObject({
			valid: true,
			acceptedRows: 2,
			rejectedRows: 2,
		});
		expect(report.issues).toEqual([
			{
				severity: "warning",
				code: "ambiguous-name",
				message:
					"Left 2 rows off the map: 1 name is shared by more than one area.",
				rows: [2, 4],
				count: 2,
				names: ["Castle"],
			},
		]);
	});

	it("tells same-named areas apart by a local authority column", () => {
		const document = createCsvImportDocument(
			"wards.csv",
			[
				["Ward", "Council", "Rate"],
				["Castle", "E07000001", "1"],
				["Castle", "Oxford", "2"],
				["Castle", "Nowhere", "3"],
				["Bridge", "E07000001", "4"],
			],
			0,
		);
		const { dataset, report } = materialiseCustomImport(
			"dataset-5",
			document,
			{
				kind: "choropleth",
				codeColumn: "Ward",
				valueColumn: "Rate",
				boundaryType: "ward",
				boundaryYear: 2026,
				nameToCodes: new Map([
					["castle", ["E05000001", "E05000002"]],
					["bridge", ["E05000003", "E05000004"]],
				]),
				parentColumn: "Council",
				parentsOf: new Map([
					["E05000001", ["E07000001"]],
					["E05000002", ["E07000178"]],
					// Both Bridge wards sit in the same authority, so the
					// parent cannot decide between them.
					["E05000003", ["E07000001"]],
					["E05000004", ["E07000001"]],
				]),
				parentNameToCodes: new Map([["oxford", ["E07000178"]]]),
			},
		);

		expect(dataset?.data).toEqual({ E05000001: 1, E05000002: 2 });
		expect(report.issues).toMatchObject([
			{
				code: "ambiguous-name",
				rows: [4, 5],
				names: ["Castle", "Bridge"],
			},
		]);
	});

	it("reports a parent column the file does not have", () => {
		const report = validateCustomImport(
			createCsvImportDocument("rates.csv", [["Ward", "Rate"]], 0),
			{
				kind: "choropleth",
				codeColumn: "Ward",
				valueColumn: "Rate",
				boundaryType: "ward",
				boundaryYear: 2026,
				parentColumn: "Council",
			},
		);

		expect(report).toMatchObject({
			valid: false,
			issues: [
				{
					code: "missing-column",
					message: expect.stringContaining("Council"),
				},
			],
		});
	});

	it("rejects a plan that refers to an absent column", () => {
		const report = validateCustomImport(
			createCsvImportDocument("rates.csv", [["Code", "Rate"]], 0),
			{
				kind: "choropleth",
				codeColumn: "Code",
				valueColumn: "Missing",
				boundaryType: "localAuthority",
				boundaryYear: 2024,
			},
		);

		expect(report).toMatchObject({
			valid: false,
			issues: [{ code: "missing-column" }],
		});
	});
});
