import { describe, expect, it } from "vitest";
import {
	buildDiagram,
	clampView,
	fitView,
	linksOf,
	zoomView,
} from "@/lib/download/diagram";
import type { SchemaGroup, SchemaTable } from "@/lib/download/schema";

const table = (
	name: string,
	keys: [string, string][] = [],
	group: SchemaGroup = "Statistics",
	kind: "table" | "view" = "table",
): SchemaTable => ({
	name,
	kind,
	group,
	description: "",
	columnCount: keys.length,
	rows: 1,
	columns: keys.map(([column, to]) => ({
		name: column,
		type: "INTEGER",
		description: "",
		primaryKey: false,
		references: { table: to, column: "id" },
	})),
	referencedBy: [],
	builtFrom: [],
	sample: [],
});

describe("linksOf", () => {
	it("joins two tables once however many keys they share", () => {
		expect(
			linksOf([
				table("edge", [
					["from_id", "area"],
					["to_id", "area"],
					["parent_id", "edge"],
				]),
			]),
		).toEqual([
			{ from: "edge", to: "area", columns: ["from_id", "to_id"] },
		]);
	});
});

describe("buildDiagram", () => {
	it("leaves out views, supporting tables and links to them", () => {
		const { boxes, links } = buildDiagram([
			table("series", [
				["dataset_id", "dataset"],
				["model_id", "model"],
			]),
			table("dataset"),
			table("model", [], "Supporting detail"),
			table("v_series", [], "Statistics", "view"),
		]);
		expect(boxes.map(({ name }) => name).sort()).toEqual([
			"dataset",
			"series",
		]);
		expect(links.map(({ to }) => to)).toEqual(["dataset"]);
	});

	it("still shows a table nobody has placed, inside the drawing", () => {
		const { boxes, height } = buildDiagram([
			table("series"),
			table("brand_new"),
		]);
		const added = boxes.find(({ name }) => name === "brand_new")!;
		expect(added.y).toBeGreaterThan(boxes[0].y);
		expect(added.y).toBeLessThan(height);
	});
});

describe("moving the map", () => {
	const frame = { width: 1000, height: 600 };
	const map = { width: 1600, height: 1500 };

	it("zooms about the pointer", () => {
		const at = { x: 300, y: 200 };
		const before = { x: -50, y: 20, scale: 0.8 };
		const after = zoomView(before, 1.5, at);
		expect(after.scale).toBeCloseTo(1.2);
		expect((at.x - after.x) / after.scale).toBeCloseTo(
			(at.x - before.x) / before.scale,
		);
		expect((at.y - after.y) / after.scale).toBeCloseTo(
			(at.y - before.y) / before.scale,
		);
	});

	it("can't be dragged out of the frame", () => {
		expect(clampView({ x: 9999, y: -9999, scale: 1 }, frame, map)).toEqual({
			x: 500,
			y: -1200,
			scale: 1,
		});
	});

	it("fits every table in the frame", () => {
		const { x, y, scale } = fitView(frame, map);
		expect(x).toBeGreaterThan(0);
		expect(y).toBeGreaterThan(0);
		expect(x + map.width * scale).toBeLessThan(frame.width);
		expect(y + map.height * scale).toBeLessThan(frame.height);
	});
});
