import { describe, expect, it } from "vitest";
import {
	decodeFormats,
	decodeSelection,
	dependantsOf,
	encodeFormats,
	encodeSelection,
	formatSize,
	resolveSelection,
	selectAll,
	selectRequiredOnly,
	summariseLicences,
	toggleModule,
	totalSize,
	type DownloadLicence,
	type DownloadModule,
} from "@/lib/download/selection";

const ogl: DownloadLicence = {
	id: "ogl-3.0",
	name: "Open Government Licence v3.0",
	url: "https://example.org/ogl",
	commercialUse: true,
	shareAlike: false,
};
const bySa: DownloadLicence = {
	id: "cc-by-sa-3.0",
	name: "Creative Commons Attribution-ShareAlike 3.0",
	url: "https://example.org/by-sa",
	commercialUse: true,
	shareAlike: true,
};

const module = (
	id: string,
	extra: Partial<DownloadModule> = {},
): DownloadModule => ({
	id,
	kind: "theme",
	label: id,
	description: "",
	alwaysIncluded: false,
	requires: [],
	datasetCount: 1,
	licences: [ogl],
	bytes: { sqlite: 100, parquet: 10 },
	...extra,
});

const MODULES: DownloadModule[] = [
	module("core", {
		kind: "foundation",
		alwaysIncluded: true,
		licences: null,
		bytes: { sqlite: 1000, parquet: 100 },
	}),
	module("boundaries", {
		kind: "foundation",
		bytes: { sqlite: null, parquet: null },
	}),
	module("economy"),
	module("politics"),
	module("politics-sharealike", {
		requires: ["politics"],
		licences: [bySa],
	}),
];

describe("resolveSelection", () => {
	it("always includes core", () => {
		expect(resolveSelection(MODULES, []).selected).toEqual(["core"]);
	});

	it("adds what a module requires and says why", () => {
		const resolved = resolveSelection(MODULES, ["politics-sharealike"]);
		expect(resolved.selected).toEqual([
			"core",
			"politics",
			"politics-sharealike",
		]);
		expect(resolved.added).toEqual([
			{ id: "politics", by: "politics-sharealike" },
		]);
	});

	it("does not report a dependency that was also chosen", () => {
		const resolved = resolveSelection(MODULES, [
			"politics-sharealike",
			"politics",
		]);
		expect(resolved.added).toEqual([]);
	});

	it("drops unknown ids and keeps registry order", () => {
		expect(
			resolveSelection(MODULES, ["economy", "nope", "boundaries"])
				.selected,
		).toEqual(["core", "boundaries", "economy"]);
	});
});

describe("toggleModule", () => {
	it("adds the required module when switching on an add-on", () => {
		const result = toggleModule(MODULES, ["core"], "politics-sharealike");
		expect(result.selected).toEqual([
			"core",
			"politics",
			"politics-sharealike",
		]);
		expect(result.added).toEqual(["politics"]);
	});

	it("removes dependants when switching off what they need", () => {
		const result = toggleModule(
			MODULES,
			["core", "politics", "politics-sharealike", "economy"],
			"politics",
		);
		expect(result.selected).toEqual(["core", "economy"]);
		expect(result.removed).toEqual(["politics-sharealike"]);
	});

	it("switches off an add-on alone", () => {
		const result = toggleModule(
			MODULES,
			["core", "politics", "politics-sharealike"],
			"politics-sharealike",
		);
		expect(result.selected).toEqual(["core", "politics"]);
		expect(result.removed).toEqual([]);
	});

	it("never removes core", () => {
		expect(toggleModule(MODULES, ["core"], "core").selected).toEqual([
			"core",
		]);
	});

	it("lists dependants transitively", () => {
		expect(dependantsOf(MODULES, "politics")).toEqual([
			"politics-sharealike",
		]);
	});
});

describe("presets", () => {
	it("selects every module or only core", () => {
		expect(selectAll(MODULES)).toHaveLength(MODULES.length);
		expect(selectRequiredOnly(MODULES)).toEqual(["core"]);
	});
});

describe("summariseLicences", () => {
	it("flags ShareAlike only when the add-on is selected", () => {
		expect(
			summariseLicences(MODULES, ["core", "politics"]).shareAlike,
		).toEqual([]);
		const summary = summariseLicences(MODULES, selectAll(MODULES));
		expect(summary.shareAlike).toEqual(["politics-sharealike"]);
		expect(summary.licences.map(({ id }) => id)).toEqual([
			"ogl-3.0",
			"cc-by-sa-3.0",
		]);
	});

	it("reports modules with no recorded licence", () => {
		expect(summariseLicences(MODULES, ["core"]).unrecorded).toEqual([
			"core",
		]);
	});
});

describe("totalSize", () => {
	it("adds measured bytes for the chosen formats", () => {
		expect(totalSize(MODULES, ["core", "economy"], ["sqlite"])).toEqual({
			bytes: 1100,
			unmeasured: [],
		});
		expect(
			totalSize(MODULES, ["core", "economy"], ["sqlite", "parquet"])
				.bytes,
		).toBe(1210);
	});

	it("names modules with no measured size", () => {
		expect(
			totalSize(MODULES, ["core", "boundaries"], ["sqlite"]).unmeasured,
		).toEqual(["boundaries"]);
	});

	it("formats sizes in decimal units", () => {
		expect(formatSize(656_000)).toBe("656 KB");
		expect(formatSize(31_105_024)).toBe("31.1 MB");
		expect(formatSize(1_210_000_000)).toBe("1.2 GB");
	});
});

describe("URL encoding", () => {
	it("round-trips a selection", () => {
		const value = encodeSelection(MODULES, ["core", "economy"]);
		expect(value).toBe("economy");
		expect(decodeSelection(MODULES, value)).toEqual(["core", "economy"]);
	});

	it("uses short names for every module and for core only", () => {
		expect(encodeSelection(MODULES, selectAll(MODULES))).toBe("all");
		expect(encodeSelection(MODULES, ["core"])).toBe("core");
		expect(decodeSelection(MODULES, "core")).toEqual(["core"]);
	});

	it("selects everything when the parameter is missing", () => {
		expect(decodeSelection(MODULES, null)).toEqual(selectAll(MODULES));
	});

	it("applies dependencies to a hand-written value", () => {
		expect(decodeSelection(MODULES, "politics-sharealike")).toEqual([
			"core",
			"politics",
			"politics-sharealike",
		]);
	});

	it("round-trips formats and ignores unknown ones", () => {
		expect(decodeFormats(encodeFormats(["parquet"]))).toEqual(["parquet"]);
		expect(decodeFormats("zip")).toEqual(["sqlite", "parquet"]);
	});
});
