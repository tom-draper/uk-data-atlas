import { DATASET_TREE } from "@uk-data-atlas/datasets";
import { frontDoorExamples, type FrontDoorExample } from "./frontDoor";
import {
	CONCEPTS,
	endpointContent,
	GET_STARTED,
	datasetPageHref,
	DATASETS_HREF,
	GUIDES,
	themeHref,
	topicHref,
	USING_THE_API,
	type NavLink,
} from "./navigation";
import { API_BASE_URL, type ApiContract } from "./openapi";

/**
 * `llms.txt` and `llms-full.txt` in the llmstxt.org format, built from the
 * docs' own navigation, the front-door examples and the spec, so the files
 * list what the site lists. Served from the website root.
 */

const SUMMARY =
	"A read-only HTTP API for UK statistical geography: boundaries across releases, how areas have changed, postcodes, named places and measure values from open data. It is in early access, so routes and responses may still change.";

const NOTES = [
	`Base URL: ${API_BASE_URL}. Every request below is a plain GET unless it says otherwise; no key is needed.`,
	"A successful JSON response wraps its result in `data`, with `atlasRelease` naming the exact build that produced it. Failures are problem documents with a stable `code`.",
	`A time series on one boundary release: \`${API_BASE_URL}/data/population/series?place=localAuthority/E06000001&on=localAuthority/2026-05-uk-bgc\` rebuilds every period on today's council boundaries. Each value has a \`method\` (\`native\`, \`exact\` or \`weighted\`) and a \`source\`; \`summary.warnings\` and \`gaps\` say what to treat with care. Standard releases: localAuthority/2026-05-uk-bgc, ward/2026-05-uk-bgc, constituency/2024-07-uk-bgc, lsoa/2021-12-ew-bgc-v5, countyAndUnitaryAuthority/2025-12-uk-bgc, itl3/2025-01-uk-bgc-v2, itl2/2025-01-uk-bgc, itl1/2025-01-uk-bgc.`,
];

/** Markdown links, `code` and bold marks removed, for a plain-text summary. */
function plain(text: string): string {
	return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "");
}

function firstSentence(text: string): string {
	return /^[\s\S]*?[.!?](?=\s|$)/.exec(plain(text))?.[0] ?? plain(text);
}

function pageLinks(site: string, links: NavLink[]): string[] {
	return links.map((link) => `- [${link.title}](${site}${link.href})`);
}

/**
 * The datasets, by theme then topic in registry order: a heading for each
 * theme, a line for each topic, and each dataset's page under its topic.
 */
function datasetSections(site: string): string[] {
	return DATASET_TREE.flatMap(({ theme, topics }) => [
		`### ${theme.label}`,
		[
			`- [${theme.label}](${site}${themeHref(theme.id)}): ${theme.description}`,
			...topics.flatMap(({ topic, datasets }) => [
				`- [${topic.label}](${site}${topicHref(topic.id)}): ${topic.description}`,
				...datasets.map(
					(dataset) =>
						`  - [${dataset.title}](${site}${datasetPageHref(dataset.id)}): ${firstSentence(dataset.summary ?? dataset.about)}`,
				),
			]),
		].join("\n"),
	]);
}

function routeLine(site: string, example: FrontDoorExample): string {
	const { operation, route } = example;
	const title = endpointContent(operation).title;
	return `- [${title}](${site}${example.href}): ${route.question} \`${example.curl}\``;
}

export function buildLlmsTxt(contract: ApiContract, site: string): string {
	const examples = frontDoorExamples(contract);
	return [
		`# ${contract.title}`,
		`> ${SUMMARY}`,
		...NOTES,
		"## Docs",
		[
			`- [OpenAPI description](${API_BASE_URL}/openapi.yaml): the contract, as OpenAPI 3.1 YAML`,
			`- [Front door in full](${site}/llms-full.txt): every front-door route below with its parameters and an example`,
			...pageLinks(site, GET_STARTED),
			...pageLinks(site, USING_THE_API),
		].join("\n"),
		"## Front door",
		examples.map((example) => routeLine(site, example)).join("\n"),
		"## Datasets",
		`- [All datasets](${site}${DATASETS_HREF}): every dataset by theme and topic, with what it covers and how to request it`,
		...datasetSections(site),
		"## Optional",
		[
			`- [API reference](${site}/docs/v1/reference): every route, generated from the spec`,
			...pageLinks(site, CONCEPTS),
			...pageLinks(site, GUIDES),
		].join("\n"),
	]
		.join("\n\n")
		.concat("\n");
}

export function buildLlmsFullTxt(contract: ApiContract, site: string): string {
	const routes = frontDoorExamples(contract).map((example) => {
		const { operation, route } = example;
		const content = endpointContent(operation);
		const parameters = operation.parameters.map(
			(p) =>
				`- \`${p.name}\` (${p.location}${p.required ? ", required" : ""}): ${firstSentence(p.description)}`,
		);
		return [
			`### ${content.title}`,
			`\`${operation.method.toUpperCase()} ${API_BASE_URL}${operation.path}\`. Docs: ${site}${example.href}`,
			plain(content.intro),
			...(content.tips
				? content.tips.map((tip) => `- ${plain(tip)}`)
				: []),
			...(parameters.length > 0
				? ["Parameters:", parameters.join("\n")]
				: []),
			`${route.question}\n\n\`\`\`sh\n${example.samples[0].code}\n\`\`\``,
		].join("\n\n");
	});
	return [
		buildLlmsTxt(contract, site).trimEnd(),
		"## Front door in full",
		routes.join("\n\n"),
	]
		.join("\n\n")
		.concat("\n");
}
