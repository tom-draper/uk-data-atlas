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
import { MEASURES } from "@/lib/relationships/measures";
import { STANDING_PATH } from "@/lib/standing/view";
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

/** The website's own tools, with the addresses that open on an answer. */
function toolLines(site: string): string[] {
	const standing = `${site}${STANDING_PATH}`;
	return [
		`- [Where do you stand?](${standing}): how a salary compares with UK employees, people of the same age and income tax payers, and how household wealth compares by age. \`${standing}?age=42&pay=80000\` opens on the answer, in the page's HTML. Add \`wealth=400000\` for the household's wealth, or \`employees=all\` to count part-time employees. \`${API_BASE_URL}/standing\` takes the same parameters and answers in JSON`,
		`- [Compare places](${site}/places/compare): two places side by side. \`${site}/places/compare/E08000003-vs-E08000035\`, by GSS code, lower code first`,
		`- [Relationships](${site}/relationships): one measure against another across the UK's councils. \`${site}/relationships?x=pay&y=house-price\`, from ${MEASURES.map(({ id }) => `\`${id}\``).join(", ")}. Needs a browser`,
		`- [Interactive map](${site}/atlas): every dataset on one map. Needs a browser`,
		`- [Fix your data](${site}/fix): correct the names and codes in a spreadsheet and add the areas each row is in. Needs a browser`,
	];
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
		"## Website tools",
		toolLines(site).join("\n"),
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
