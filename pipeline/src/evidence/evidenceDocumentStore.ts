import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { sha256, stableGzip } from "@uk-data-atlas/artifacts";
import { publicJson } from "@uk-data-atlas/atlas-db";
import type { EvidenceDocument } from "@uk-data-atlas/catalogue/node";

/**
 * Evidence documents are stored gzipped: the JSON shrinks about eight times,
 * and the API sends the stored bytes as they are to a client that accepts
 * gzip. `bytes` and `contentHash` describe the JSON a client reads.
 */
const artifactPath = (id: string) => `documents/${id}.json.gz`;

const describe = (id: string, body: string, gzipBytes: number) => ({
	id,
	artifact: artifactPath(id),
	bytes: Buffer.byteLength(body),
	gzipBytes,
	contentHash: sha256(body),
});

export const writeEvidenceDocument = (
	directory: string,
	id: string,
	data: unknown,
): EvidenceDocument => {
	const body = `${publicJson({ schemaVersion: 1, data })}\n`;
	const gzipped = stableGzip(body, { level: 9 });
	mkdirSync(join(directory, "documents"), { recursive: true });
	writeFileSync(join(directory, artifactPath(id)), gzipped);
	return describe(id, body, gzipped.length);
};

export const cachedEvidenceMeasure = (
	directory: string,
	id: string,
	sourceHash: string,
	compilerHash: string,
): EvidenceDocument | undefined => {
	const path = join(directory, artifactPath(`measure-${id}`));
	if (!existsSync(path)) return undefined;
	const gzipped = readFileSync(path);
	const body = gunzipSync(gzipped).toString("utf8");
	const existing: { data: { compilerHash?: string; inputsHash?: string } } =
		JSON.parse(body);
	if (
		existing.data.compilerHash !== compilerHash ||
		existing.data.inputsHash !== sourceHash
	)
		return undefined;
	return describe(`measure-${id}`, body, gzipped.length);
};

/**
 * Remove every file in the documents directory the manifest does not list:
 * plain copies an earlier build wrote, and documents for retired measures.
 */
export const removeUnlistedEvidenceDocuments = (
	directory: string,
	documents: readonly EvidenceDocument[],
) => {
	const listed = new Set(documents.map(({ artifact }) => artifact));
	const folder = join(directory, "documents");
	let removed = 0;
	for (const name of existsSync(folder) ? readdirSync(folder) : []) {
		if (listed.has(`documents/${name}`)) continue;
		rmSync(join(folder, name), { recursive: true, force: true });
		removed += 1;
	}
	return removed;
};
