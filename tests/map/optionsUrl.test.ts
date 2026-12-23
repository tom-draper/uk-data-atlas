import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { declaredOptionMeasures } from "@/lib/datasets/declared";
import {
	mapOptionsFromSearchParams,
	writeMapOptions,
} from "@/lib/map/optionsUrl";

describe("map option URLs", () => {
	it("omits every default option", () => {
		const params = new URLSearchParams("period=2024");
		writeMapOptions(params, DEFAULT_MAP_OPTIONS);
		expect(params.toString()).toBe("period=2024");
	});

	it("keeps the default opacity when the URL has none", () => {
		const options = mapOptionsFromSearchParams(new URLSearchParams());
		expect(options.visibility.overlayOpacity).toBe(
			DEFAULT_MAP_OPTIONS.visibility.overlayOpacity,
		);
	});

	it("restores an explicit zero opacity", () => {
		const options = mapOptionsFromSearchParams(
			new URLSearchParams("opacity=0"),
		);
		expect(options.visibility.overlayOpacity).toBe(0);
	});

	it("round-trips non-default map and legend appearance", () => {
		const options = mapOptionsFromSearchParams(
			new URLSearchParams(
				"theme=turbo&base=darkMatter&opacity=0.25&range.housePrice=100000,500000&measure.housePrice=mean&selected.localElection=lab&excluded.localElection=con,ld&percentage.localElection=10,40",
			),
		);
		expect(options.theme.id).toBe("turbo");
		expect(options.baseStyle.id).toBe("darkMatter");
		expect(options.visibility.overlayOpacity).toBe(0.25);
		expect(options["house-price"]).toMatchObject({
			measure: "mean",
			colorRange: { min: 100000, max: 500000 },
		});
		expect(options["local-election"]).toMatchObject({
			mode: "percentage",
			selected: "lab",
			excluded: ["con", "ld"],
			percentageRange: { min: 10, max: 40 },
		});

		const params = new URLSearchParams();
		writeMapOptions(params, options);
		expect(params.toString()).toBe(
			"theme=turbo&base=darkMatter&opacity=0.25&range.housePrice=100000%2C500000&measure.housePrice=mean&selected.localElection=lab&excluded.localElection=con%2Cld&percentage.localElection=10%2C40",
		);
	});

	it("keeps the colour range names of datasets that moved to kebab-case ids", () => {
		const options = mapOptionsFromSearchParams(
			new URLSearchParams(
				"range.brexitConstituency=40,60&selected.generalElection=ld",
			),
		);
		expect(options["brexit-constituency"].colorRange).toEqual({
			min: 40,
			max: 60,
		});
		expect(options["general-election"]).toMatchObject({
			mode: "percentage",
			selected: "ld",
		});

		const params = new URLSearchParams();
		writeMapOptions(params, options);
		expect(params.toString()).toBe(
			"range.brexitConstituency=40%2C60&selected.generalElection=ld",
		);
	});

	it("keeps the measure chosen on each deprivation edition", () => {
		const params = new URLSearchParams(
			"measure.imd=employmentScore&measure.imd-2015=incomeScore",
		);
		const options = mapOptionsFromSearchParams(params);
		expect(options.imd.measure).toBe("employmentScore");
		expect(options["imd-2015"].measure).toBe("incomeScore");

		const written = new URLSearchParams();
		writeMapOptions(written, options);
		expect(written.toString()).toBe(params.toString());
	});

	it("round-trips every declared measure with its own and a changed range", () => {
		for (const [key, measures] of Object.entries(
			declaredOptionMeasures(),
		)) {
			for (const measure of measures) {
				for (const colorRange of [
					measure.colorRange,
					measures[0].colorRange,
					{ min: 1, max: 2 },
				]) {
					const options = {
						...DEFAULT_MAP_OPTIONS,
						[key]: { measure: measure.id, colorRange },
					};
					const params = new URLSearchParams();
					writeMapOptions(params, options);
					expect(mapOptionsFromSearchParams(params)).toEqual(options);
				}
			}
		}
	});

	it("ignores a measure the dataset does not have", () => {
		expect(
			mapOptionsFromSearchParams(new URLSearchParams("measure.imd=nope")),
		).toEqual(DEFAULT_MAP_OPTIONS);
	});

	it("ignores malformed and unsupported values", () => {
		const options = mapOptionsFromSearchParams(
			new URLSearchParams(
				"theme=nope&base=nope&opacity=2&range.housePrice=bad,2&measure.housePrice=median&percentage.localElection=50,10",
			),
		);
		expect(options).toEqual(DEFAULT_MAP_OPTIONS);
	});
});
