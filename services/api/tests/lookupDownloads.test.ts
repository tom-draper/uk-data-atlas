import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterEach, test } from "vitest";
import {
	type AreaInventory,
	areaIdentityTable,
	compileLookupManifest,
	createAreaLookup,
	LookupDownloads,
	QUEUED_LOOKUP_BYTES,
	renderLookup,
} from "@uk-data-atlas/areas";
import { createApiServer } from "../src/apiServer";
import { route } from "./boundRoute";
import { testContext } from "./routeFixtures";

const wards = {
	schemaVersion: 1 as const,
	contentHash: "sha256:wards",
	geography: "ward",
	boundaryRelease: "2025-05",
	codeProperty: "WD25CD",
	nameProperty: "WD25NM",
	areas: Array.from({ length: 12_000 }, (_, index) => ({
		code: `E05${String(index).padStart(6, "0")}`,
		name: `Ward ${index}, Ynys Môn`,
	})),
};
const table = () =>
	areaIdentityTable({ ...wards, artifact: "areas/ward/2025-05.json" });
const lookupManifest = compileLookupManifest([table()]);
const listed = lookupManifest.lookups[0].formats.csv;
const text = Buffer.from(renderLookup(table(), "csv").body);

const context = (areas = wards.areas, manifest = lookupManifest) =>
	testContext({
		boundaryRegistry: {
			schemaVersion: 1,
			contentHash: "sha256:registry",
			releases: [],
		},
		areaInventory: {
			schemaVersion: 1,
			contentHash: "sha256:areas",
			boundaryRegistryHash: "sha256:registry",
			releases: [
				{
					id: wards.boundaryRelease,
					geography: wards.geography,
					status: "available",
					recordCount: areas.length,
					artifact: "areas/ward/2025-05.json",
					contentHash: wards.contentHash,
					codeProperty: wards.codeProperty,
					nameProperty: wards.nameProperty,
				},
			],
		} as AreaInventory,
		areaLookup: createAreaLookup([{ ...wards, areas }]),
		lookupManifest: manifest,
	});

let close: (() => Promise<unknown>) | undefined;
afterEach(async () => {
	await close?.();
	close = undefined;
});

const serve = async (areas?: typeof wards.areas) => {
	const server = createApiServer({
		...context(areas),
		lookupDownloads: new LookupDownloads(),
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	close = () => new Promise((resolve) => server.close(resolve));
	const { port } = server.address() as AddressInfo;
	return async (headers: Record<string, string> = {}, method = "GET") => {
		const sent = httpRequest({
			port,
			method,
			path: "/v1/lookups/areas-ward-2025-05",
			headers,
		});
		sent.end();
		const [response] = (await once(sent, "response")) as [IncomingMessage];
		const chunks: Buffer[] = [];
		for await (const chunk of response) chunks.push(chunk as Buffer);
		return {
			status: response.statusCode,
			headers: response.headers,
			body: Buffer.concat(chunks),
		};
	};
};

test("serves a large lookup gzipped or decoded, with the hash of its text", async () => {
	assert.ok(listed.bytes >= QUEUED_LOOKUP_BYTES);
	const get = await serve();
	const [gzipped, plain] = await Promise.all([
		get({ "accept-encoding": "gzip" }),
		get(),
	]);
	assert.equal(gzipped.status, 200);
	assert.equal(gzipped.headers["content-encoding"], "gzip");
	assert.equal(
		gzipped.headers["content-length"],
		String(gzipped.body.length),
	);
	assert.deepEqual(gunzipSync(gzipped.body), text);
	assert.equal(plain.headers["content-encoding"], undefined);
	assert.deepEqual(plain.body, text);
	const digest = createHash("sha256").update(text).digest("base64url");
	assert.equal(plain.headers.etag, `"sha256-${digest}"`);
	assert.equal(gzipped.headers.etag, `"sha256-${digest}-gzip"`);
	const unchanged = await get({ "if-none-match": plain.headers.etag! });
	assert.equal(unchanged.status, 304);
	const head = await get({}, "HEAD");
	assert.equal(head.status, 200);
	assert.equal(head.body.length, 0);
	assert.equal(head.headers["content-length"], String(text.length));
});

test("refuses a large lookup that is not the bytes its manifest lists", async () => {
	const get = await serve(wards.areas.slice(1));
	assert.equal((await get()).status, 503);
});

test("renders a lookup once for the requests that share it", async () => {
	const downloads = new LookupDownloads();
	let read = 0;
	const request = {
		table: () => {
			read += 1;
			return table();
		},
		format: "csv" as const,
		listed,
	};
	const [first, second] = await Promise.all([
		downloads.render(request),
		downloads.render(request),
	]);
	assert.equal(first, second);
	assert.equal(downloads.get(request), first);
	assert.equal(read, 1);
});

test("renders the next lookup after one that fails", async () => {
	const downloads = new LookupDownloads(0);
	const failing = downloads.render({
		table: () => {
			throw new Error("unreadable");
		},
		format: "ndjson",
		listed: lookupManifest.lookups[0].formats.ndjson,
	});
	const next = downloads.render({ table, format: "csv", listed });
	await assert.rejects(failing, /unreadable/);
	assert.ok(await next);
	assert.equal(downloads.get({ table, format: "csv", listed }), undefined);
});

test("serves a lookup without rows as an empty body", () => {
	const manifest = compileLookupManifest([
		areaIdentityTable({
			...wards,
			artifact: "areas/ward/2025-05.json",
			areas: [],
		}),
	]);
	const response = route(
		"GET",
		"/v1/lookups/areas-ward-2025-05?format=ndjson",
		context([], manifest),
	);
	assert.equal(response.status, 200);
	assert.equal(response.representation?.body, "");
});
