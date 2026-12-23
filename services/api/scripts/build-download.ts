import { buffer } from "node:stream/consumers";
import {
	buildDownload,
	createAreaGeometryCache,
} from "@uk-data-atlas/geometry";
import {
	downloadHeader,
	readDownloadJob,
} from "../src/mapResources/downloadBuilder";

// One download, asked for on stdin and written to stdout. Nothing is written
// when it is unavailable.
const { repositoryRoot, build } = readDownloadJob(await buffer(process.stdin));
const built = await buildDownload(
	createAreaGeometryCache(repositoryRoot, 1),
	build,
);
if (built) {
	process.stdout.write(downloadHeader(built));
	process.stdout.write(built.body);
}
