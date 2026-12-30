import { globSync, readFileSync } from "node:fs";
import type { AddressInfo, Server } from "node:net";
import { isValidElement, type ReactElement } from "react";
import { Request as DocsRequest, SpecExample } from "@/components/docs/Example";
import { operationExample } from "@/lib/docs/samples";
import {
	API_BASE_URL,
	API_ORIGIN,
	findOperationById,
	loadApiContract,
	type DocsRequestBody,
} from "@/lib/docs/openapi";

/**
 * Sends every request the docs show to a real server. The guides name measures,
 * releases and crosswalks that change as data is added, so a page can go out of
 * date without anyone editing it.
 */
interface Example {
	url: string;
	body?: DocsRequestBody | null;
	/** The problem code the page says it gets, or undefined when it answers. */
	refusal?: string;
}

/** The API is its own TypeScript project, so it is loaded by path, untyped. */
interface ApiModule {
	readApiCatalogues(repositoryRoot: string): unknown;
	createApiServer(catalogues: unknown): Server;
}

/** Requests in the prose's code samples that are there to be refused. */
const REFUSED_SAMPLES: Record<string, string> = {
	[`${API_BASE_URL}/data/house-price-median/value?period=2022&geography=ward&codeYear=2020&place=E92000001`]:
		"aggregation_not_supported",
};

/** What a placeholder in a request stands for, from the step before it. */
const RELEASE = "2023-05-uk-bgc-v2";

/** Pages under `app/docs/v1` with no route parameters, as page.tsx paths. */
const PAGES = globSync("app/docs/v1/**/page.tsx")
	.filter((file) => !file.includes("["))
	.sort();

const children = (value: unknown): unknown[] =>
	Array.isArray(value)
		? value
		: value && typeof value === "object"
			? Object.values(value)
			: [];

/** Every request in a page's element tree, components left uncalled. */
function* requestsIn(node: unknown): Generator<Example> {
	if (typeof node === "string") {
		// A template or a `params=` argument completes these, so skip them.
		for (const [url] of node.matchAll(/https:\/\/[^\s"'`<>\\)]+/g))
			if (
				url.startsWith(`${API_BASE_URL}/`) &&
				!url.includes("{") &&
				(url.includes("?") || !node.includes("params="))
			)
				yield { url, refusal: REFUSED_SAMPLES[url] };
		return;
	}
	if (!isValidElement(node)) {
		for (const child of children(node)) yield* requestsIn(child);
		return;
	}
	const { type, props } = node as ReactElement<Record<string, unknown>>;
	if (type === DocsRequest) yield props as unknown as Example;
	else if (type === SpecExample) {
		const operation = findOperationById(
			loadApiContract(),
			props.id as string,
		);
		yield {
			url: operationExample(operation).url,
			body: operation.requestBody,
		};
	} else for (const child of children(props)) yield* requestsIn(child);
}

describe("requests in the docs", () => {
	let server: Server | undefined;
	let origin = "";

	beforeAll(async () => {
		const api = (await import(
			/* @vite-ignore */ `${process.cwd()}/services/api/src/server.ts`
		)) as ApiModule;
		const started = api.createApiServer(
			api.readApiCatalogues(process.cwd()),
		);
		server = started;
		await new Promise<void>((ready) => {
			started.listen(0, "127.0.0.1", ready);
		});
		origin = `http://127.0.0.1:${(started.address() as AddressInfo).port}`;
	}, 120_000);
	afterAll(() => {
		server?.close();
	});

	const answer = async ({ url, body }: Example) => {
		const response = await fetch(
			url.replace(API_ORIGIN, origin).replace("{release}", RELEASE),
			{
				...(body && {
					method: "POST",
					headers: { "content-type": body.contentType },
					body: body.example,
				}),
			},
		);
		const text = await response.text();
		if (response.ok) return undefined;
		const problem = JSON.parse(text) as { code?: string; detail?: string };
		return problem.code ?? `${response.status} ${problem.detail}`;
	};

	it.each(PAGES)("answer as %s says", { timeout: 120_000 }, async (file) => {
		const { default: Page } = (await import(
			/* @vite-ignore */ `${process.cwd()}/${file}`
		)) as { default: () => unknown };
		const examples = [...requestsIn(await Page())];
		// A page whose requests this can't see would pass without being checked.
		if (/<(Request|SpecExample)\b/.test(readFileSync(file, "utf8")))
			expect(examples).not.toEqual([]);

		const wrong = [];
		for (const example of examples) {
			const refusal = await answer(example);
			if (refusal !== example.refusal)
				wrong.push({ url: example.url, refusal });
		}
		expect(wrong).toEqual([]);
	});
});
