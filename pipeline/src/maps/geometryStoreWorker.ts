import { readGeometrySourceLookup } from "@uk-data-atlas/geometry";
import { serveSyncJobs } from "../lib/syncWorkerPool.ts";
import {
	createGeometryStoreCompiler,
	type GeometryStoreJob,
} from "./buildGeometryStore.ts";

let compile: ReturnType<typeof createGeometryStoreCompiler> | undefined;
serveSyncJobs<
	GeometryStoreJob,
	ReturnType<ReturnType<typeof createGeometryStoreCompiler>>,
	{ root: string }
>((job, { root }) => {
	compile ??= createGeometryStoreCompiler(
		root,
		readGeometrySourceLookup(root),
	);
	return compile(job);
});
