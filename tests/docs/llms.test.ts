import { describe, expect, it } from "vitest";
import { DATASET_TREE, REGISTERED_DATASETS } from "@uk-data-atlas/datasets";
import { buildLlmsFullTxt, buildLlmsTxt } from "@/lib/docs/llms";
import { frontDoorExamples } from "@/lib/docs/frontDoor";
import { datasetPageHref, readingOrder } from "@/lib/docs/navigation";
import { loadApiContract } from "@/lib/docs/openapi";
import { readView } from "@/lib/standing/view";
import { directionRoutes } from "./directionRoutes";

const SITE = "https://example.test";
const contract = loadApiContract();
const text = buildLlmsTxt(contract, SITE);
const lines = text.split("\n");

describe("llms.txt", () => {
	it("follows the llmstxt.org layout", () => {
		expect(lines[0]).toBe("# UK Data Atlas API");
		expect(lines[2]).toMatch(/^> .+/);
		const sections = lines.filter((line) => line.startsWith("## "));
		expect(sections).toEqual([
			"## Docs",
			"## Front door",
			"## Website tools",
			"## Datasets",
			"## Optional",
		]);
		for (const line of lines.filter((line) => line.startsWith("- "))) {
			expect(line).toMatch(/^- \[[^\]]+\]\(https?:\/\/[^)\s]+\)/);
		}
		expect(text.endsWith("\n")).toBe(true);
	});

	it("links the spec and the changelog", () => {
		expect(text).toContain("(https://api.ukdataatlas.com/v1/openapi.yaml)");
		expect(text).toContain(`(${SITE}/docs/v1/changelog)`);
	});

	it("only links pages the docs have", () => {
		const pages = new Set(
			readingOrder(contract).map((link) => `${SITE}${link.href}`),
		);
		const tools = [
			"/where-do-you-stand",
			"/places/compare",
			"/relationships",
			"/atlas",
			"/fix",
		];
		const links = [...text.matchAll(/\]\((\S+?)\)/g)].map((m) => m[1]);
		for (const link of links.filter((link) => link.startsWith(SITE))) {
			expect(
				pages.has(link) ||
					tools.includes(link.slice(SITE.length)) ||
					link === `${SITE}/llms-full.txt`,
				link,
			).toBe(true);
		}
	});

	it("lists the datasets by theme, then topic, in registry order", () => {
		const section = lines.slice(
			lines.indexOf("## Datasets") + 1,
			lines.indexOf("## Optional"),
		);
		expect(section.filter((line) => line.startsWith("### "))).toEqual(
			DATASET_TREE.map(({ theme }) => `### ${theme.label}`),
		);
		const topicLines = section.filter((line) =>
			/^- \[[^\]]+\]\(\S+\/datasets\/[^/]+\/[^/)]+\)/.test(line),
		);
		expect(topicLines).toHaveLength(
			DATASET_TREE.flatMap(({ topics }) => topics).length,
		);
		const datasetLines = section.filter((line) => line.startsWith("  - "));
		expect(datasetLines).toHaveLength(REGISTERED_DATASETS.length);
		for (const dataset of REGISTERED_DATASETS)
			expect(
				datasetLines.filter((line) =>
					line.includes(`(${SITE}${datasetPageHref(dataset.id)})`),
				),
				dataset.id,
			).toHaveLength(1);
	});

	it("gives addresses that open on an answer", () => {
		const [address] = text.match(/\S+\?age=[^`]+/)!;
		expect(
			readView(new URL(address.replace("`", "")).searchParams),
		).toEqual({
			view: { age: 42, pay: 80_000, workers: "fullTime" },
			answered: true,
		});
	});

	it("lists every front-door route once, with its curl example", () => {
		const front = lines.slice(
			lines.indexOf("## Front door") + 1,
			lines.indexOf("## Website tools"),
		);
		const routes = front.filter((line) => line.startsWith("- "));
		const examples = frontDoorExamples(contract);
		expect(routes).toHaveLength(examples.length);
		for (const example of examples) {
			expect(
				routes.filter((line) => line.includes(example.curl)),
				example.url,
			).toHaveLength(1);
		}
	});
});

describe("llms-full.txt", () => {
	const full = buildLlmsFullTxt(contract, SITE);

	it("starts with llms.txt and adds each route's parameters", () => {
		expect(full.startsWith(text.trimEnd())).toBe(true);
		for (const example of frontDoorExamples(contract)) {
			expect(full).toContain(example.samples[0].code);
		}
		expect(full).toContain("- `q` (query, required)");
	});
});
