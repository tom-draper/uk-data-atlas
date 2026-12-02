export type EvidenceDocument = {
	id: string;
	artifact: string;
	/** Size of the JSON once the stored gzip is undone. */
	bytes: number;
	/** Size of the gzipped file on disk. */
	gzipBytes: number;
	contentHash: string;
};
export type EvidenceManifest = {
	schemaVersion: 1;
	contentHash: string;
	dataCatalogHash: string;
	documents: EvidenceDocument[];
};
