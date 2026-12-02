import { isMainModule } from "../lib/entrypoint.ts";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBoundaryProperties } from "../geographies/boundaryProperties.ts";

const path = fileURLToPath(import.meta.url);
if (isMainModule(import.meta.url))
	await buildBoundaryProperties(resolve(dirname(path), "../../.."));
